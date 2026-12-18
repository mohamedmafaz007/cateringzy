import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/app_config.dart';
import 'token_storage.dart';

final tokenStorageProvider = Provider<TokenStorage>((ref) => TokenStorage());

final dioProvider = Provider<Dio>((ref) {
  final storage = ref.watch(tokenStorageProvider);
  return DioClient(storage: storage).dio;
});

class DioClient {
  final TokenStorage storage;
  late final Dio dio;
  bool _isRefreshing = false;
  bool _resolvedAndroidDevHost = false;
  final List<Completer<String?>> _refreshWaiters = [];

  bool get _canAutoProbeAndroidDevHost =>
      !kIsWeb &&
      defaultTargetPlatform == TargetPlatform.android &&
      AppConfig.environment == AppEnvironment.development &&
      !AppConfig.hasCustomBaseUrl;

  DioClient({required this.storage}) {
    final isRemoteTarget = !_canAutoProbeAndroidDevHost;
    dio = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: Duration(seconds: isRemoteTarget ? 60 : 15),
        receiveTimeout: Duration(seconds: isRemoteTarget ? 65 : 25),
        headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      ),
    );

    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          if (_canAutoProbeAndroidDevHost && !_resolvedAndroidDevHost) {
            await _probeAndroidDevHost();
            options.baseUrl = dio.options.baseUrl;
          }
          final token = await storage.getAccessToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final requestOptions = error.requestOptions;

          // If an Android dev connection fails (e.g. emulator 10.0.2.2 vs USB 127.0.0.1), re-probe and retry once
          final isNetworkFail = error.type == DioExceptionType.connectionTimeout ||
              error.type == DioExceptionType.connectionError;
          if (_canAutoProbeAndroidDevHost &&
              isNetworkFail &&
              requestOptions.extra['hostRetried'] != true) {
            final switched = await _probeAndroidDevHost(force: true);
            if (switched) {
              requestOptions.extra['hostRetried'] = true;
              requestOptions.baseUrl = dio.options.baseUrl;
              try {
                final retryRes = await dio.fetch(requestOptions);
                return handler.resolve(retryRes);
              } on DioException catch (retryErr) {
                return handler.next(retryErr);
              }
            }
          }

          final isAuthEndpoint = requestOptions.path.contains('/auth/login') ||
              requestOptions.path.contains('/auth/refresh') ||
              requestOptions.path.contains('/auth/register');

          if (error.response?.statusCode == 401 &&
              !isAuthEndpoint &&
              requestOptions.extra['retried'] != true) {
            final newToken = await _refreshAccessToken();
            if (newToken != null && newToken.isNotEmpty) {
              requestOptions.extra['retried'] = true;
              requestOptions.headers['Authorization'] = 'Bearer $newToken';
              try {
                final retryResponse = await dio.fetch(requestOptions);
                return handler.resolve(retryResponse);
              } on DioException catch (retryErr) {
                return handler.next(retryErr);
              }
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  Future<bool> _probeAndroidDevHost({bool force = false}) async {
    if (_resolvedAndroidDevHost && !force) return false;
    final candidates = AppConfig.developmentAndroidCandidates;
    try {
      final results = await Future.wait(
        candidates.map((base) async {
          try {
            final probe = Dio(
              BaseOptions(
                baseUrl: base,
                connectTimeout: const Duration(milliseconds: 1800),
                receiveTimeout: const Duration(milliseconds: 1800),
              ),
            );
            final res = await probe.get('/health');
            if (res.statusCode == 200) return base;
          } catch (_) {}
          return null;
        }),
      );
      final working = results.whereType<String>().firstOrNull;
      if (working != null) {
        final changed = dio.options.baseUrl != working;
        dio.options.baseUrl = working;
        _resolvedAndroidDevHost = true;
        return changed;
      }
    } catch (_) {}
    _resolvedAndroidDevHost = true;
    return false;
  }

  Future<String?> _refreshAccessToken() async {
    if (_isRefreshing) {
      final completer = Completer<String?>();
      _refreshWaiters.add(completer);
      return completer.future;
    }

    _isRefreshing = true;
    try {
      final refreshToken = await storage.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        _resolveWaiters(null);
        return null;
      }

      final refreshDio = Dio(BaseOptions(baseUrl: dio.options.baseUrl));
      final res = await refreshDio.post(
        '/auth/refresh',
        data: {'refreshToken': refreshToken},
      );

      final payload = res.data is Map<String, dynamic> ? res.data['data'] : null;
      if (payload is Map<String, dynamic>) {
        final nextAccess = payload['accessToken']?.toString();
        final nextRefresh = payload['refreshToken']?.toString();
        if (nextAccess != null && nextRefresh != null) {
          await storage.saveTokens(
            accessToken: nextAccess,
            refreshToken: nextRefresh,
          );
          _resolveWaiters(nextAccess);
          return nextAccess;
        }
      }
      await storage.clear();
      _resolveWaiters(null);
      return null;
    } catch (_) {
      await storage.clear();
      _resolveWaiters(null);
      return null;
    } finally {
      _isRefreshing = false;
    }
  }

  void _resolveWaiters(String? token) {
    for (final c in _refreshWaiters) {
      if (!c.isCompleted) c.complete(token);
    }
    _refreshWaiters.clear();
  }
}

