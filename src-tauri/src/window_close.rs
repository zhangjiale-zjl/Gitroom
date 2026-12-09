use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path};

const FILE_NAME: &str = "window-close.json";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum CloseAction {
    Background,
    Quit,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
pub(crate) struct ClosePreferences {
    action: CloseAction,
    remember: bool,
}

impl Default for ClosePreferences {
    fn default() -> Self {
        Self {
            action: CloseAction::Background,
            remember: true,
        }
    }
}

impl ClosePreferences {
    fn load(directory: &Path) -> Option<Self> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Stored {
            Preferences(ClosePreferences),
            Legacy(Legacy),
        }
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        enum Legacy {
            Ask,
            Background,
            Quit,
        }

        match serde_json::from_reader(fs::File::open(directory.join(FILE_NAME)).ok()?).ok()? {
            Stored::Preferences(preferences) => Some(preferences),
            Stored::Legacy(Legacy::Ask) => Some(Self {
                remember: false,
                ..Self::default()
            }),
            Stored::Legacy(Legacy::Background) => Some(Self::default()),
            Stored::Legacy(Legacy::Quit) => Some(Self {
                action: CloseAction::Quit,
                remember: true,
            }),
        }
    }

    fn save(self, directory: &Path) -> io::Result<()> {
        fs::create_dir_all(directory)?;
        let mut file = tempfile::NamedTempFile::new_in(directory)?;
        serde_json::to_writer(&mut file, &self)?;
        file.as_file().sync_all()?;
        file.persist(directory.join(FILE_NAME))
            .map_err(|err| err.error)?;
        Ok(())
    }
}

#[cfg(feature = "desktop")]
pub(crate) mod native {
    use super::{CloseAction, ClosePreferences};
    use crate::desktop::data_directory;
    use serde::Serialize;
    use std::sync::Mutex;
    use tauri::{
        menu::MenuBuilder,
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        App, AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent,
    };
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    const TRAY_ID: &str = "gitroom";
    const QUIT: &str = "Quit Gitroom";
    #[derive(Clone, Copy, PartialEq, Eq, Serialize)]
    #[serde(rename_all = "camelCase")]
    enum Purpose {
        Close,
        Settings,
    }

    #[derive(Clone, Serialize)]
    pub(crate) struct WindowDialog {
        id: u32,
        purpose: Purpose,
        preferences: ClosePreferences,
        error: Option<String>,
    }

    #[derive(Default)]
    pub(crate) struct Dialogs {
        sequence: u32,
        pending: Option<WindowDialog>,
    }

    fn restore(app: &AppHandle) {
        if let Some(main) = app.get_webview_window("main") {
            let result = (|| -> tauri::Result<()> {
                main.show()?;
                if main.is_minimized()? {
                    main.unminimize()?;
                }
                main.set_focus()
            })();
            if let Err(error) = result {
                app.dialog()
                    .message(format!("Could not restore Gitroom.\n{error}"))
                    .show(|_| {});
            }
        }
    }

    fn hide_main(window: &WebviewWindow) -> tauri::Result<()> {
        window.hide()?;
        crate::diff_window::close_all(window.app_handle());
        Ok(())
    }

    fn ensure_tray(app: &AppHandle) -> Result<(), String> {
        if app.tray_by_id(TRAY_ID).is_some() {
            return Ok(());
        }
        let menu = MenuBuilder::new(app)
            .text("tray-open", "Open Gitroom")
            .text("tray-settings", "Settings…")
            .separator()
            .text("tray-quit", QUIT)
            .build()
            .map_err(|err| err.to_string())?;
        let icon = app
            .default_window_icon()
            .ok_or("The Gitroom icon is unavailable.")?;
        TrayIconBuilder::with_id(TRAY_ID)
            .icon(icon.clone())
            .tooltip("Gitroom")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    restore(tray.app_handle());
                }
            })
            .on_menu_event(|app, event| match event.id().as_ref() {
                "tray-open" => restore(app),
                "tray-settings" => {
                    restore(app);
                    if let Some(main) = app.get_webview_window("main") {
                        if let Err(error) = open_settings(main) {
                            app.dialog().message(error).show(|_| {});
                        }
                    }
                }
                "tray-quit" => app.exit(0),
                _ => {}
            })
            .build(app)
            .map_err(|err| err.to_string())?;
        Ok(())
    }

    fn saved(window: &WebviewWindow) -> Option<ClosePreferences> {
        ClosePreferences::load(&data_directory(window.app_handle()).ok()?)
    }

    fn show_dialog(
        window: &WebviewWindow,
        purpose: Purpose,
        preferences: Option<ClosePreferences>,
        error: Option<String>,
    ) -> Result<(), String> {
        let state = window.state::<Mutex<Dialogs>>();
        let mut dialogs = state.lock().map_err(|err| err.to_string())?;
        if dialogs.pending.is_some() {
            return Ok(());
        }
        dialogs.sequence += 1;
        let request = WindowDialog {
            id: dialogs.sequence,
            purpose,
            preferences: preferences.unwrap_or(ClosePreferences {
                remember: purpose == Purpose::Close,
                ..ClosePreferences::default()
            }),
            error,
        };
        // Keep the request until answered, including when × is clicked before the webview subscribes.
        window
            .emit_to(window.label(), "window-dialog", &request)
            .map_err(|err| err.to_string())?;
        dialogs.pending = Some(request);
        Ok(())
    }

    #[tauri::command]
    pub(crate) fn open_settings(window: WebviewWindow) -> Result<(), String> {
        show_dialog(&window, Purpose::Settings, saved(&window), None)
    }

    #[tauri::command]
    pub(crate) fn pending_window_dialog(
        state: State<'_, Mutex<Dialogs>>,
    ) -> Result<Option<WindowDialog>, String> {
        Ok(state.lock().map_err(|err| err.to_string())?.pending.clone())
    }

    #[tauri::command]
    pub(crate) fn answer_window_dialog(
        window: WebviewWindow,
        id: u32,
        preferences: Option<ClosePreferences>,
        keep_open: bool,
    ) -> Result<(), String> {
        let state = window.state::<Mutex<Dialogs>>();
        let mut dialogs = state.lock().map_err(|err| err.to_string())?;
        let Some(dialog) = dialogs.pending.as_mut().filter(|request| request.id == id) else {
            return Ok(());
        };
        if let Some(preferences) = preferences {
            let closing = dialog.purpose == Purpose::Close;
            if closing && preferences.action == CloseAction::Background {
                ensure_tray(window.app_handle())?;
            }
            preferences
                .save(&data_directory(window.app_handle())?)
                .map_err(|err| format!("Could not save the close preference. {err}"))?;
            if !closing && keep_open {
                dialog.preferences = preferences;
                return Ok(());
            }
            if closing {
                match preferences.action {
                    CloseAction::Background => hide_main(&window)
                        .map_err(|err| format!("Could not hide the window. {err}"))?,
                    CloseAction::Quit => window.app_handle().exit(0),
                }
            }
        }
        dialogs.pending = None;
        Ok(())
    }

    pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
        app.manage(Mutex::new(Dialogs::default()));
        let main = app
            .get_webview_window("main")
            .ok_or("Gitroom main window is unavailable")?;
        let window = main.clone();
        main.on_window_event(move |event| {
            let WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            if window
                .state::<Mutex<Dialogs>>()
                .lock()
                .unwrap()
                .pending
                .is_some()
            {
                api.prevent_close();
                return;
            }
            let app = window.app_handle();
            let preferences = saved(&window);
            let automatic = preferences.filter(|p| p.remember).map(|p| p.action);
            if automatic == Some(CloseAction::Quit) {
                return;
            }
            api.prevent_close();
            let error = if automatic == Some(CloseAction::Background) {
                match ensure_tray(app).and_then(|_| hide_main(&window).map_err(|err| err.to_string())) {
                    Ok(()) => return,
                    Err(reason) => Some(format!("Could not run in the background. {reason}")),
                }
            } else {
                None
            };
            if let Err(reason) = show_dialog(&window, Purpose::Close, preferences, error) {
                let app = app.clone();
                window
                    .dialog()
                    .message(format!("Could not display the close options. {reason}"))
                    .parent(&window)
                    .title("Close Gitroom")
                    .kind(MessageDialogKind::Warning)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        QUIT.into(),
                        "Cancel".into(),
                    ))
                    .show_with_result(move |result| {
                        if matches!(result, MessageDialogResult::Custom(label) if label == QUIT) {
                            app.exit(0);
                        }
                    });
            }
        });
        // A temporarily unavailable notification area must not prevent the main window from opening.
        if let Err(error) = ensure_tray(app.handle()) {
            eprintln!("Gitroom system tray: {error}");
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_close_prompts_with_remember_checked_and_saved_choices_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(ClosePreferences::load(dir.path()), None);
        assert!(ClosePreferences::default().remember);
        for action in [CloseAction::Background, CloseAction::Quit] {
            for remember in [true, false] {
                let preferences = ClosePreferences { action, remember };
                preferences.save(dir.path()).unwrap();
                assert_eq!(ClosePreferences::load(dir.path()), Some(preferences));
            }
        }
    }

    #[test]
    fn reads_existing_close_modes_and_recovers_from_invalid_preferences() {
        let dir = tempfile::tempdir().unwrap();
        for (json, expected) in [
            (r#""background""#, Some(ClosePreferences::default())),
            (
                r#""quit""#,
                Some(ClosePreferences {
                    action: CloseAction::Quit,
                    remember: true,
                }),
            ),
            (
                r#""ask""#,
                Some(ClosePreferences {
                    remember: false,
                    ..ClosePreferences::default()
                }),
            ),
            ("invalid preference", None),
        ] {
            fs::write(dir.path().join(FILE_NAME), json).unwrap();
            assert_eq!(ClosePreferences::load(dir.path()), expected);
        }
    }
}
