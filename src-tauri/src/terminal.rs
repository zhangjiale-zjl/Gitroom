use crate::{desktop::Desktop, repository::Result};
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{Arc, Condvar, Mutex},
};
use tauri::{ipc::Channel, AppHandle, Manager, State};

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Packet {
    Data { bytes: Vec<u8> },
    Exit { code: u32 },
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Control {
    Input { text: String },
    Resize { cols: u16, rows: u16 },
    Ack { bytes: usize },
    Close,
}

struct Session {
    master: Option<Box<dyn MasterPty + Send>>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    flow: Arc<(Mutex<Option<usize>>, Condvar)>,
}
impl Drop for Session {
    fn drop(&mut self) {
        if let Ok(mut used) = self.flow.0.lock() {
            *used = None;
            self.flow.1.notify_all();
        }
        let _ = self.killer.kill();
    }
}
type Key = (String, String);
#[derive(Default)]
pub struct Sessions(Mutex<HashMap<Key, Session>>);
fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.clamp(2, 600),
        rows: rows.clamp(1, 300),
        pixel_width: 0,
        pixel_height: 0,
    }
}
#[tauri::command]
pub fn terminal_open(
    app: AppHandle,
    id: String,
    session: String,
    output: Channel<Packet>,
    cols: u16,
    rows: u16,
) -> Result<()> {
    let workspace = app.state::<Desktop>().repos.get(&id)?;
    let sessions = app.state::<Sessions>();
    let mut all = sessions.0.lock().map_err(|e| e.to_string())?;
    let key = (id, session);
    if all.contains_key(&key) {
        return Err("Terminal already exists.".into());
    }
    let pair = native_pty_system()
        .openpty(size(cols, rows))
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let mut cmd = CommandBuilder::new(
        std::path::PathBuf::from(
            std::env::var_os("SystemRoot").ok_or("Windows directory unavailable")?,
        )
        .join("System32/WindowsPowerShell/v1.0/powershell.exe"),
    );
    #[cfg(windows)]
    cmd.arg("-NoLogo");
    #[cfg(not(windows))]
    let mut cmd = CommandBuilder::new(std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into()));
    cmd.cwd(&workspace.workdir);
    let mut read = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let flow = Arc::new((Mutex::new(Some(0usize)), Condvar::new()));
    all.insert(
        key.clone(),
        Session {
            master: Some(pair.master),
            writer,
            killer: child.clone_killer(),
            flow: flow.clone(),
        },
    );
    let data = output.clone();
    let reader = std::thread::spawn(move || {
        let mut buf = [0; 4096];
        while let Ok(n) = read.read(&mut buf) {
            if n == 0 {
                break;
            }
            let Ok(lock) = flow.0.lock() else { break };
            let Ok(mut guard) = flow
                .1
                .wait_while(lock, |used| used.is_some_and(|v| v >= 65536))
            else {
                break;
            };
            let Some(used) = guard.as_mut() else { break };
            *used += n;
            drop(guard);
            if data
                .send(Packet::Data {
                    bytes: buf[..n].to_vec(),
                })
                .is_err()
            {
                break;
            }
        }
    });
    let state = app.clone();
    std::thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
        let master = state
            .state::<Sessions>()
            .0
            .lock()
            .ok()
            .and_then(|mut map| map.get_mut(&key).and_then(|s| s.master.take()));
        drop(master);
        let _ = reader.join();
        let _ = output.send(Packet::Exit { code });
        if let Ok(mut sessions) = state.state::<Sessions>().0.lock() {
            sessions.remove(&key);
        }
    });
    Ok(())
}
#[tauri::command]
pub fn terminal_control(
    sessions: State<Sessions>,
    id: String,
    session: String,
    control: Control,
) -> Result<()> {
    let mut map = sessions.0.lock().map_err(|e| e.to_string())?;
    let key = (id, session);
    if matches!(control, Control::Close) {
        map.remove(&key);
        return Ok(());
    }
    let entry = map.get_mut(&key).ok_or("Terminal session ended.")?;
    match control {
        Control::Input { text } => entry
            .writer
            .write_all(text.as_bytes())
            .and_then(|_| entry.writer.flush())
            .map_err(|e| e.to_string()),
        Control::Resize { cols, rows } => entry
            .master
            .as_ref()
            .ok_or("Terminal session ended.")?
            .resize(size(cols, rows))
            .map_err(|e| e.to_string()),
        Control::Ack { bytes } => {
            let mut value = entry.flow.0.lock().map_err(|e| e.to_string())?;
            if let Some(n) = value.as_mut() {
                *n = n.saturating_sub(bytes)
            }
            entry.flow.1.notify_one();
            Ok(())
        }
        Control::Close => Ok(()),
    }
}
