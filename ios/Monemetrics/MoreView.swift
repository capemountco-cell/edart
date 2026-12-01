import SwiftUI

/// More: the token and service address, and what this app does and doesn't do.
struct MoreView: View {
    @EnvironmentObject private var store: Store
    @State private var token = ""
    @State private var base = ""
    @State private var saved: String?

    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 18) {
                AppHeader()
                MonoLabel("Settings").padding(.top, 8)

                VStack(alignment: .leading, spacing: 10) {
                    SectionLabel(text: "Monemetrics token")
                    if store.usingBuiltInToken {
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.seal.fill").foregroundColor(Theme.win)
                            Text("Connected with the built-in token")
                                .font(.system(size: 15, weight: .semibold)).foregroundColor(Theme.text)
                        }
                        .accessibilityElement(children: .combine)
                    }
                    SecureField(store.usingBuiltInToken ? "Paste a token to replace the built-in one"
                                : store.hasToken ? "Saved. Type a new one to replace it." : "Paste your token", text: $token)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .padding(14)
                        .foregroundColor(Theme.text)
                        .background(Theme.card)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.cardLine))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel("Monemetrics token")
                    Text("The same token as in the Mac app’s Settings. It stays in this iPhone’s Keychain and is never shown.")
                        .font(.system(size: 13)).foregroundColor(Theme.faint)
                }

                VStack(alignment: .leading, spacing: 10) {
                    SectionLabel(text: "Service address")
                    TextField(Store.defaultBase, text: $base)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .padding(14)
                        .foregroundColor(Theme.text)
                        .background(Theme.card)
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.cardLine))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel("Service address")
                }

                Button {
                    if !token.isEmpty { store.setToken(token) }
                    store.base = base
                    token = ""
                    saved = nil
                    Task {
                        await store.load()
                        saved = store.error ?? (store.hasToken ? "Saved. Your trades are loading." : "Add a token first.")
                    }
                } label: {
                    Text("Save and check")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .foregroundColor(Theme.ground)
                        .background(Theme.gold)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)

                if let saved {
                    Text(saved).font(.system(size: 15)).foregroundColor(Theme.text)
                }

                Divider().overlay(Theme.line)

                VStack(alignment: .leading, spacing: 8) {
                    Text("Trading runs on the server")
                        .font(.system(size: 17, weight: .semibold)).foregroundColor(Theme.text)
                    Text("The bot trades on its own every 2 seconds. This app only shows what it did: it never buys, sells or pauses, and asks for your trades at most once a minute.")
                        .font(.system(size: 15)).foregroundColor(Theme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if store.hasToken {
                    Button(role: .destructive) {
                        store.setToken("")
                        saved = "Token removed from this iPhone."
                    } label: {
                        Text(store.usingBuiltInToken ? "Stop using the built-in token" : "Remove the token")
                            .font(.system(size: 16, weight: .semibold))
                            .frame(maxWidth: .infinity, minHeight: 46)
                            .foregroundColor(Theme.lose)
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.cardLine))
                    }
                    .buttonStyle(.plain)
                }

                Text("Monemetrics \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")")
                    .font(.system(size: 13)).foregroundColor(Theme.faint)
            }
            .padding(.horizontal, 20)
            .padding(.top, 20)
        }
        .onAppear {
            base = store.base == Store.defaultBase ? "" : store.base
        }
    }
}
