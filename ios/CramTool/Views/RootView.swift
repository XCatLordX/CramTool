import SwiftUI
import CramCore

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(Library.self) private var lib
    @Environment(\.scenePhase) private var phase
    @State private var tab = 0

    var body: some View {
        @Bindable var app = app
        TabView(selection: $tab) {
            HomeView()
                .tabItem { Label("刷題", systemImage: "checklist") }.tag(0)
            WrongBookView()
                .tabItem { Label("錯題本", systemImage: "bookmark") }.tag(1)
                .badge(lib.wrongCount)
            NotesView()
                .tabItem { Label("筆記", systemImage: "book") }.tag(2)
            StatsView()
                .tabItem { Label("統計", systemImage: "chart.bar") }.tag(3)
            SettingsView()
                .tabItem { Label("設定", systemImage: "gearshape") }.tag(4)
        }
        .fullScreenCover(item: $app.quiz) { s in
            QuizView(session: s).environment(app).environment(lib)
        }
        .fullScreenCover(item: $app.exam) { s in
            ExamView(session: s).environment(app).environment(lib)
        }
        .overlay(alignment: .bottom) {
            if let m = app.toastMessage {
                ToastView(message: m).transition(.opacity).allowsHitTesting(false)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: app.toastMessage)
        .onChange(of: phase) { _, p in if p != .active { app.saveNow() } }
    }
}
