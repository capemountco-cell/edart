//! Keeping the Mac awake while Monemetrics trades, and the menu bar's words.
//!
//! A trading run stops when the Mac sleeps, so Monemetrics can hold the Mac
//! awake the way a menu bar "caffeine" app does: `caffeinate` for the
//! system (and optionally the display), and `pmset disablesleep` for a
//! closed lid, which needs an administrator's password and stays set even
//! if Monemetrics crashes. This module holds the rules; the shell runs the
//! commands.

use serde::{Deserialize, Serialize};

/// How awake the Mac is kept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AwakeMode {
    /// Normal sleep.
    Off,
    /// The system stays awake; the display may sleep.
    System,
    /// The system and the display stay awake.
    SystemDisplay,
    /// The system stays awake even with the lid closed.
    LidClosed,
}

impl AwakeMode {
    /// The `caffeinate` flags for this mode; none when it holds nothing.
    pub fn caffeinate_flags(self) -> Option<&'static str> {
        match self {
            AwakeMode::Off => None,
            AwakeMode::System | AwakeMode::LidClosed => Some("-i"),
            AwakeMode::SystemDisplay => Some("-di"),
        }
    }

    /// Whether this mode needs sleep turned off system-wide (`pmset`).
    pub fn needs_lid(self) -> bool {
        self == AwakeMode::LidClosed
    }

    /// The menu's first line.
    pub fn status_text(self) -> &'static str {
        match self {
            AwakeMode::Off => "Status: Off - Mac can sleep",
            AwakeMode::System => "Status: On - Keep System Awake",
            AwakeMode::SystemDisplay => "Status: On - System + Display Awake",
            AwakeMode::LidClosed => "Status: On - Even with Lid Closed",
        }
    }

    /// The menu item that picks this mode.
    pub fn label(self) -> &'static str {
        match self {
            AwakeMode::Off => "Turn Off - Allow Sleep",
            AwakeMode::System => "Keep System Awake",
            AwakeMode::SystemDisplay => "Keep System + Display Awake",
            AwakeMode::LidClosed => "Keep Awake with Lid Closed",
        }
    }

    pub const ALL: [AwakeMode; 4] = [
        AwakeMode::System,
        AwakeMode::SystemDisplay,
        AwakeMode::LidClosed,
        AwakeMode::Off,
    ];
}

/// What is kept on disk between launches (`awake.json`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AwakeState {
    /// The mode the user picked; none until they pick one.
    #[serde(default)]
    pub mode: Option<AwakeMode>,
    /// Sleep is turned off system-wide (`pmset disablesleep 1`) by Monemetrics.
    #[serde(default)]
    pub lid_sleep_disabled: bool,
    /// Monemetrics is running. Set at launch and cleared at a clean quit, so a
    /// launch that finds it set knows the last session ended uncleanly.
    #[serde(default)]
    pub session_open: bool,
    /// Open Monemetrics when the user logs in. None: never chosen (on).
    #[serde(default)]
    pub start_at_login: Option<bool>,
}

/// A change to system-wide sleep that needs an administrator's password.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LidChange {
    /// `pmset -a disablesleep 1`
    DisableSleep,
    /// `pmset -a disablesleep 0`
    RestoreSleep,
}

impl LidChange {
    pub fn pmset_value(self) -> &'static str {
        match self {
            LidChange::DisableSleep => "1",
            LidChange::RestoreSleep => "0",
        }
    }
}

/// What to do at launch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Launch {
    /// The last session ended without cleaning up and left sleep off
    /// system-wide: ask whether to keep it or restore normal sleep.
    AskAboutLid,
    /// Hold the saved mode (or nothing).
    Apply(AwakeMode),
}

impl AwakeState {
    /// The mode in force: the user's pick, or off.
    pub fn current(&self) -> AwakeMode {
        self.mode.unwrap_or(AwakeMode::Off)
    }

    pub fn starts_at_login(&self) -> bool {
        self.start_at_login.unwrap_or(true)
    }

    /// Decide what launch does, before marking the session open.
    pub fn on_launch(&self) -> Launch {
        if self.session_open && self.lid_sleep_disabled {
            Launch::AskAboutLid
        } else {
            Launch::Apply(self.current())
        }
    }

    /// A trading run started: keep the system awake unless the user
    /// already chose a mode. Returns the mode turned on, if any.
    pub fn on_run_start(&mut self) -> Option<AwakeMode> {
        if self.mode.is_none() {
            self.mode = Some(AwakeMode::System);
            Some(AwakeMode::System)
        } else {
            None
        }
    }

    /// Switch to `mode`: the system-wide sleep change it needs, if any.
    /// The caller runs it and then calls [`AwakeState::lid_done`].
    pub fn switch(&mut self, mode: AwakeMode) -> Option<LidChange> {
        self.mode = Some(mode);
        self.lid_change_for(mode)
    }

    /// The system-wide change needed to be in `mode` from where things are.
    pub fn lid_change_for(&self, mode: AwakeMode) -> Option<LidChange> {
        match (mode.needs_lid(), self.lid_sleep_disabled) {
            (true, false) => Some(LidChange::DisableSleep),
            (false, true) => Some(LidChange::RestoreSleep),
            _ => None,
        }
    }

    /// A system-wide change went through (the user gave the password).
    pub fn lid_done(&mut self, change: LidChange) {
        self.lid_sleep_disabled = change == LidChange::DisableSleep;
    }

    /// A system-wide change was refused or failed: fall back to the mode
    /// that matches how things really are.
    pub fn lid_failed(&mut self) {
        if self.lid_sleep_disabled {
            self.mode = Some(AwakeMode::LidClosed);
        } else if self.mode == Some(AwakeMode::LidClosed) {
            self.mode = Some(AwakeMode::System);
        }
    }

    /// At a clean quit: system-wide sleep goes back to normal.
    pub fn on_quit(&self) -> Option<LidChange> {
        self.lid_sleep_disabled.then_some(LidChange::RestoreSleep)
    }
}

/// The text next to the icon in the menu bar: today's profit.
pub fn profit_title(realized_cents: Option<f64>) -> String {
    match realized_cents.filter(|c| c.is_finite()) {
        None => "Monemetrics".into(),
        Some(c) if c >= 0.0 => format!("▲ ${:.2}", c / 100.0),
        Some(c) => format!("▼ ${:.2}", -c / 100.0),
    }
}

/// "Today: +$1.23 (3 trades)".
pub fn today_line(realized_cents: f64, closed: u32) -> String {
    if closed == 0 {
        return "Today: no finished trades yet".into();
    }
    let sign = if realized_cents < 0.0 { "-" } else { "+" };
    let trades = if closed == 1 { "trade" } else { "trades" };
    format!(
        "Today: {sign}${:.2} ({closed} {trades})",
        realized_cents.abs() / 100.0
    )
}

/// "Balance: $24.11".
pub fn balance_line(cents: Option<f64>) -> String {
    match cents.filter(|c| c.is_finite()) {
        Some(c) => format!("Balance: ${:.2}", c / 100.0),
        None => "Balance: —".into(),
    }
}

/// The login item: a LaunchAgent that opens the app by its bundle id
/// when the user logs in.
pub fn launch_agent_plist(label: &str, bundle_id: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{label}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/bin/open</string>
        <string>-b</string>
        <string>{bundle_id}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
</dict>
</plist>
"#
    )
}

/// Whether the trading run should be started again by itself: the user
/// hasn't pressed Stop since launch (or since pressing Start), a token is
/// saved, and nothing is running.
pub fn should_auto_trade(user_stopped: bool, token_set: bool, running: bool) -> bool {
    !user_stopped && token_set && !running
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modes_map_to_caffeinate_and_pmset() {
        assert_eq!(AwakeMode::Off.caffeinate_flags(), None);
        assert_eq!(AwakeMode::System.caffeinate_flags(), Some("-i"));
        assert_eq!(AwakeMode::SystemDisplay.caffeinate_flags(), Some("-di"));
        assert_eq!(AwakeMode::LidClosed.caffeinate_flags(), Some("-i"));
        assert!(AwakeMode::LidClosed.needs_lid());
        assert!(!AwakeMode::System.needs_lid());
    }

    #[test]
    fn switching_turns_system_wide_sleep_off_and_back_on_only_when_needed() {
        let mut s = AwakeState::default();
        assert_eq!(s.switch(AwakeMode::System), None);
        let change = s.switch(AwakeMode::LidClosed);
        assert_eq!(change, Some(LidChange::DisableSleep));
        s.lid_done(change.unwrap());
        assert!(s.lid_sleep_disabled);
        assert_eq!(s.switch(AwakeMode::LidClosed), None);
        let back = s.switch(AwakeMode::SystemDisplay);
        assert_eq!(back, Some(LidChange::RestoreSleep));
        s.lid_done(back.unwrap());
        assert!(!s.lid_sleep_disabled);
        assert_eq!(s.current(), AwakeMode::SystemDisplay);
    }

    #[test]
    fn a_refused_password_leaves_the_mode_matching_reality() {
        let mut s = AwakeState::default();
        s.switch(AwakeMode::LidClosed);
        s.lid_failed();
        assert_eq!(s.current(), AwakeMode::System);
        let mut on = AwakeState {
            lid_sleep_disabled: true,
            mode: Some(AwakeMode::LidClosed),
            ..Default::default()
        };
        on.switch(AwakeMode::Off);
        on.lid_failed();
        assert_eq!(on.current(), AwakeMode::LidClosed);
    }

    #[test]
    fn an_unclean_quit_with_the_lid_setting_on_is_noticed() {
        let crashed = AwakeState {
            session_open: true,
            lid_sleep_disabled: true,
            mode: Some(AwakeMode::LidClosed),
            ..Default::default()
        };
        assert_eq!(crashed.on_launch(), Launch::AskAboutLid);
        let clean = AwakeState {
            session_open: false,
            ..crashed.clone()
        };
        assert_eq!(clean.on_launch(), Launch::Apply(AwakeMode::LidClosed));
        let crashed_no_lid = AwakeState {
            session_open: true,
            mode: Some(AwakeMode::System),
            ..Default::default()
        };
        assert_eq!(crashed_no_lid.on_launch(), Launch::Apply(AwakeMode::System));
        assert_eq!(crashed.on_quit(), Some(LidChange::RestoreSleep));
        assert_eq!(AwakeState::default().on_quit(), None);
    }

    #[test]
    fn a_trading_run_turns_on_keep_awake_unless_the_user_chose() {
        let mut s = AwakeState::default();
        assert_eq!(s.on_run_start(), Some(AwakeMode::System));
        assert_eq!(s.on_run_start(), None);
        let mut off = AwakeState {
            mode: Some(AwakeMode::Off),
            ..Default::default()
        };
        assert_eq!(off.on_run_start(), None);
        assert_eq!(off.current(), AwakeMode::Off);
    }

    #[test]
    fn the_menu_bar_shows_todays_profit() {
        assert_eq!(profit_title(None), "Monemetrics");
        assert_eq!(profit_title(Some(123.0)), "▲ $1.23");
        assert_eq!(profit_title(Some(0.0)), "▲ $0.00");
        assert_eq!(profit_title(Some(-40.4)), "▼ $0.40");
        assert_eq!(today_line(123.0, 3), "Today: +$1.23 (3 trades)");
        assert_eq!(today_line(-50.0, 1), "Today: -$0.50 (1 trade)");
        assert_eq!(today_line(0.0, 0), "Today: no finished trades yet");
        assert_eq!(balance_line(Some(2411.0)), "Balance: $24.11");
        assert_eq!(balance_line(None), "Balance: —");
    }

    #[test]
    fn trading_restarts_by_itself_unless_the_user_stopped_it() {
        assert!(should_auto_trade(false, true, false));
        assert!(!should_auto_trade(true, true, false));
        assert!(!should_auto_trade(false, false, false));
        assert!(!should_auto_trade(false, true, true));
    }

    #[test]
    fn the_login_item_opens_the_app_by_bundle_id() {
        let plist = launch_agent_plist("com.capemountco.edart.login", "com.capemountco.edart");
        assert!(plist.contains("<string>com.capemountco.edart</string>"));
        assert!(plist.contains("<key>RunAtLoad</key>"));
        assert!(AwakeState::default().starts_at_login());
    }
}
