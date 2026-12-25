import SwiftUI
import WebKit

struct WebView: UIViewRepresentable {
    let url: URL
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        return webView
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {
        if uiView.url != url {
            uiView.load(URLRequest(url: url))
        }
    }
}

struct ContentView: View {
    var body: some View {
        WebView(url: Bundle.main.url(forResource: "index", withExtension: "html")!)
            .ignoresSafeArea()
    }
}

@main
struct SatrancAkademiApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}
