use tauri::{
    webview::{NewWindowFeatures, NewWindowResponse},
    App, AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

const MAIN_WINDOW: &str = "main";
const DIFF_WINDOW_PREFIX: &str = "diff-preview-";
const MIN_DIFF_WIDTH: f64 = 445.0;
const MIN_DIFF_HEIGHT: f64 = 245.0;

pub(crate) fn create_main(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == MAIN_WINDOW)
        .ok_or("Gitroom main window configuration is unavailable")?;
    let handle = app.handle().clone();
    WebviewWindowBuilder::from_config(app, config)?
        .on_new_window(move |url, features| open_diff(&handle, url, features))
        .build()?;
    Ok(())
}

fn open_diff(
    app: &AppHandle,
    url: Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<tauri::Wry> {
    let instance = url
        .query()
        .and_then(|query| query.strip_prefix("instance="))
        .and_then(|value| value.parse::<u32>().ok());
    let Some(instance) = instance else {
        return NewWindowResponse::Deny;
    };
    let Some(main) = app.get_webview_window(MAIN_WINDOW) else {
        return NewWindowResponse::Deny;
    };
    if url.path() != "/diff-window.html"
        || url.fragment().is_some()
        || !main
            .url()
            .is_ok_and(|current| current.origin() == url.origin())
    {
        return NewWindowResponse::Deny;
    }

    match build_diff(app, &main, instance, features) {
        Ok(window) => NewWindowResponse::Create { window },
        Err(error) => {
            eprintln!("Gitroom Diff window: {error}");
            NewWindowResponse::Deny
        }
    }
}

fn build_diff(
    app: &AppHandle,
    main: &WebviewWindow,
    instance: u32,
    features: NewWindowFeatures,
) -> tauri::Result<WebviewWindow> {
    let label = format!("{DIFF_WINDOW_PREFIX}{instance}");
    let builder = WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::External(Url::parse("about:blank").expect("blank page URL")),
    )
    .window_features(features)
    .title("Diff · Gitroom")
    .decorations(false)
    .shadow(true)
    .visible(false)
    .min_inner_size(MIN_DIFF_WIDTH, MIN_DIFF_HEIGHT);
    #[cfg(windows)]
    let builder = builder.owner(main)?;
    #[cfg(not(windows))]
    let _ = main;
    builder.build()
}

pub(crate) fn close_all(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if label.starts_with(DIFF_WINDOW_PREFIX) {
            if let Err(error) = window.destroy() {
                eprintln!("Gitroom Diff window: {error}");
            }
        }
    }
}
