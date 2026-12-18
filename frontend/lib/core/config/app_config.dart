enum AppEnvironment { development, staging, production }

class AppConfig {
  AppConfig._();

  static const String _envName = String.fromEnvironment(
    'APP_ENV',
    defaultValue: 'development',
  );

  static const String _customBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static AppEnvironment get environment {
    switch (_envName.toLowerCase()) {
      case 'production':
      case 'prod':
        return AppEnvironment.production;
      case 'staging':
        return AppEnvironment.staging;
      default:
        return AppEnvironment.development;
    }
  }

  static bool get hasCustomBaseUrl => _customBaseUrl.isNotEmpty;

  static List<String> get developmentAndroidCandidates => const [
        'http://127.0.0.1:3000/api/v1',
        'http://10.0.2.2:3000/api/v1',
      ];

  /// Configurable API Base URL via `--dart-define=API_BASE_URL=...`
  /// Defaults per environment:
  /// - development: `http://127.0.0.1:3000/api/v1` (with automatic `10.0.2.2` probe on Android emulator)
  /// - staging: `https://cateringzy-api.onrender.com/api/v1`
  /// - production: `https://cateringzy-api.onrender.com/api/v1`
  static String get apiBaseUrl {
    if (_customBaseUrl.isNotEmpty) {
      return _customBaseUrl.endsWith('/')
          ? _customBaseUrl.substring(0, _customBaseUrl.length - 1)
          : _customBaseUrl;
    }
    switch (environment) {
      case AppEnvironment.production:
        return 'https://cateringzy-api.onrender.com/api/v1';
      case AppEnvironment.staging:
        return 'https://cateringzy-api.onrender.com/api/v1';
      case AppEnvironment.development:
        return 'http://127.0.0.1:3000/api/v1';
    }
  }
}
