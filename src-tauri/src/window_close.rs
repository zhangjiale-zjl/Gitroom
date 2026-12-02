use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path};

const FILE_NAME: &str = "window-close.json";

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum CloseBehavior {
    #[default]
    Ask,
    Background,
    Quit,
}

impl CloseBehavior {
    fn load(directory: &Path) -> Self {
        fs::File::open(directory.join(FILE_NAME))
            .ok()
            .and_then(|file| serde_json::from_reader(file).ok())
            .unwrap_or_default()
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
    use super::CloseBehavior;
    use crate::desktop::data_directory;
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri::{
        menu::MenuBuilder,
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        App, AppHandle, Manager, WebviewWindow, WindowEvent,
    };
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    const TRAY_ID: &str = "gitroom";
    const BACKGROUND: &str = "Run in background";
    const QUIT: &str = "Quit Gitroom";
    const CANCEL: &str = "Cancel";
    struct PromptOpen(AtomicBool);

    fn remember(app: &AppHandle, behavior: CloseBehavior) -> Result<(), String> {
        behavior
            .save(&data_directory(app)?)
            .map_err(|err| err.to_string())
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

    fn ensure_tray(app: &AppHandle) -> Result<(), String> {
        if app.tray_by_id(TRAY_ID).is_some() {
            return Ok(());
        }
        let menu = MenuBuilder::new(app)
            .text("tray-open", "Open Gitroom")
            .text("tray-ask", "Ask on next close")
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
                "tray-ask" => {
                    restore(app);
                    if let Err(error) = remember(app, CloseBehavior::Ask) {
                        app.dialog()
                            .message(format!("Could not reset the close preference.\n{error}"))
                            .show(|_| {});
                    }
                }
                "tray-quit" => app.exit(0),
                _ => {}
            })
            .build(app)
            .map_err(|err| err.to_string())?;
        Ok(())
    }

    fn release_prompt(window: &WebviewWindow) {
        window
            .state::<PromptOpen>()
            .0
            .store(false, Ordering::Release);
    }

    fn cannot_hide(window: &WebviewWindow, reason: String) {
        let main = window.clone();
        let message = format!("Gitroom could not move to the system tray.\n{reason}\n\nQuit now or keep the window open.");
        window
            .dialog()
            .message(message)
            .parent(window)
            .title("Close Gitroom")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                QUIT.into(),
                CANCEL.into(),
            ))
            .show_with_result(move |result| {
                release_prompt(&main);
                if matches!(result, MessageDialogResult::Custom(label) if label == QUIT) {
                    main.app_handle().exit(0);
                }
            });
    }

    fn apply(window: &WebviewWindow, behavior: CloseBehavior) {
        match behavior {
            CloseBehavior::Background => {
                if let Err(error) = window.hide() {
                    cannot_hide(window, error.to_string());
                    return;
                }
            }
            CloseBehavior::Quit => window.app_handle().exit(0),
            CloseBehavior::Ask => {}
        }
        release_prompt(window);
    }

    fn ask(window: &WebviewWindow) {
        let main = window.clone();
        let message = concat!(
            "Keep Gitroom running in the system tray or quit?\n\n",
            "Gitroom will remember your choice. To choose again, right-click the tray icon ",
            "and select “Ask on next close”."
        );
        window.dialog()
            .message(message)
            .parent(window)
            .title("Close Gitroom")
            .buttons(MessageDialogButtons::YesNoCancelCustom(BACKGROUND.into(), QUIT.into(), CANCEL.into()))
            .show_with_result(move |result| {
                let behavior = match result {
                    MessageDialogResult::Custom(label) if label == BACKGROUND => CloseBehavior::Background,
                    MessageDialogResult::Custom(label) if label == QUIT => CloseBehavior::Quit,
                    _ => { release_prompt(&main); return; }
                };
                if let Err(error) = remember(main.app_handle(), behavior) {
                    let window = main.clone();
                    main.dialog()
                        .message(format!("Could not save the close preference. Your choice will apply this time.\n{error}"))
                        .parent(&main).kind(MessageDialogKind::Warning)
                        .show(move |_| apply(&window, behavior));
                } else {
                    apply(&main, behavior);
                }
            });
    }

    pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
        app.manage(PromptOpen(AtomicBool::new(false)));
        let main = app
            .get_webview_window("main")
            .ok_or("Gitroom main window is unavailable")?;
        let window = main.clone();
        main.on_window_event(move |event| {
            let WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            let app = window.app_handle();
            let behavior = data_directory(app)
                .map(|dir| CloseBehavior::load(&dir))
                .unwrap_or_default();
            if behavior == CloseBehavior::Quit {
                return;
            }
            api.prevent_close();
            if window.state::<PromptOpen>().0.swap(true, Ordering::AcqRel) {
                return;
            }
            match ensure_tray(app) {
                Err(error) => cannot_hide(&window, error),
                Ok(()) if behavior == CloseBehavior::Background => apply(&window, behavior),
                Ok(()) => ask(&window),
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
    fn first_close_asks_and_choices_survive_reopening_the_profile() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(CloseBehavior::load(dir.path()), CloseBehavior::Ask);
        for behavior in [
            CloseBehavior::Background,
            CloseBehavior::Quit,
            CloseBehavior::Ask,
        ] {
            behavior.save(dir.path()).unwrap();
            assert_eq!(CloseBehavior::load(dir.path()), behavior);
        }
        fs::write(dir.path().join(FILE_NAME), b"invalid preference").unwrap();
        assert_eq!(CloseBehavior::load(dir.path()), CloseBehavior::Ask);
    }
}
