import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TokenStorage {
  static const _accessKey = 'cateringzy_access_token';
  static const _refreshKey = 'cateringzy_refresh_token';
  static const _roleKey = 'cateringzy_user_role';
  static const _localeKey = 'cateringzy_app_locale';

  final FlutterSecureStorage _storage;

  TokenStorage([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
    String? role,
  }) async {
    await _storage.write(key: _accessKey, value: accessToken);
    await _storage.write(key: _refreshKey, value: refreshToken);
    if (role != null) {
      await _storage.write(key: _roleKey, value: role);
    }
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessKey);
  Future<String?> getRefreshToken() => _storage.read(key: _refreshKey);
  Future<String?> getSavedRole() => _storage.read(key: _roleKey);

  Future<String?> getSavedLocale() async {
    try {
      return await _storage.read(key: _localeKey);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveLocale(String languageCode) async {
    try {
      await _storage.write(key: _localeKey, value: languageCode);
    } catch (_) {}
  }

  Future<void> clear() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _roleKey);
  }
}

