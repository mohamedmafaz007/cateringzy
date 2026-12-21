import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/app_config.dart';
import '../../core/errors/app_exception.dart';
import '../../core/network/dio_client.dart';
import '../../core/network/token_storage.dart';
import '../models/user_models.dart';

enum SessionRestoreStatus {
  unauthenticated,
  authenticated,
  sessionExpired,
  networkError,
}

class SessionRestoreResult {
  final SessionRestoreStatus status;
  final UserModel? user;
  final String? previousRole;
  final String? errorMessage;

  const SessionRestoreResult({
    required this.status,
    this.user,
    this.previousRole,
    this.errorMessage,
  });
}

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    dio: ref.watch(dioProvider),
    tokenStorage: ref.watch(tokenStorageProvider),
  );
});

class WhatsappCapabilities {
  final bool enabled;
  final bool smsFallbackAvailable;
  final int pollIntervalSeconds;
  final int challengeTtlSeconds;

  const WhatsappCapabilities({
    required this.enabled,
    required this.smsFallbackAvailable,
    required this.pollIntervalSeconds,
    required this.challengeTtlSeconds,
  });

  factory WhatsappCapabilities.fromJson(Map<String, dynamic> json) {
    return WhatsappCapabilities(
      enabled: json['enabled'] == true,
      smsFallbackAvailable: json['smsFallbackAvailable'] != false,
      pollIntervalSeconds: (json['pollIntervalSeconds'] as num?)?.toInt() ?? 3,
      challengeTtlSeconds: (json['challengeTtlSeconds'] as num?)?.toInt() ?? 600,
    );
  }
}

class WhatsappChallengeStart {
  final String id;
  final String statusToken;
  final String pendingSessionId;
  final String sessionToken;
  final String phoneE164;
  final String url;
  final int expiresInSeconds;
  final int pollIntervalSeconds;

  const WhatsappChallengeStart({
    required this.id,
    required this.statusToken,
    required this.pendingSessionId,
    required this.sessionToken,
    required this.phoneE164,
    required this.url,
    required this.expiresInSeconds,
    required this.pollIntervalSeconds,
  });

  factory WhatsappChallengeStart.fromJson(Map<String, dynamic> json) {
    return WhatsappChallengeStart(
      id: json['id'].toString(),
      statusToken: json['statusToken'].toString(),
      pendingSessionId: json['pendingSessionId'].toString(),
      sessionToken: json['sessionToken'].toString(),
      phoneE164: json['phoneE164'].toString(),
      url: json['url'].toString(),
      expiresInSeconds: (json['expiresInSeconds'] as num?)?.toInt() ?? 600,
      pollIntervalSeconds: (json['pollIntervalSeconds'] as num?)?.toInt() ?? 3,
    );
  }
}

class WhatsappChallengeStatus {
  final String status; // pending | verified | consumed | expired
  final int expiresInSeconds;
  final String? hint; // sender_hidden | sender_mismatch | wrong_code | null
  final bool fallbackAvailable;

  const WhatsappChallengeStatus({
    required this.status,
    required this.expiresInSeconds,
    this.hint,
    this.fallbackAvailable = true,
  });

  bool get isVerified => status == 'verified' || status == 'consumed';
  bool get isExpired => status == 'expired';
  bool get isPending => status == 'pending';

  factory WhatsappChallengeStatus.fromJson(Map<String, dynamic> json) {
    return WhatsappChallengeStatus(
      status: json['status']?.toString() ?? 'pending',
      expiresInSeconds: (json['expiresInSeconds'] as num?)?.toInt() ?? 0,
      hint: json['hint']?.toString(),
      fallbackAvailable: json['fallbackAvailable'] != false,
    );
  }
}

class AuthRepository {
  final Dio dio;
  final TokenStorage tokenStorage;

  AuthRepository({required this.dio, required this.tokenStorage});

  Future<Map<String, dynamic>> sendOtp({
    required String mobileNumber,
    required String purpose,
  }) async {
    try {
      final res = await dio.post('/auth/otp/send', data: {
        'mobileNumber': mobileNumber,
        'purpose': purpose,
      });
      return Map<String, dynamic>.from(res.data['data'] as Map);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<bool> verifyOtp({
    required String mobileNumber,
    required String purpose,
    required String otp,
  }) async {
    try {
      final res = await dio.post('/auth/otp/verify', data: {
        'mobileNumber': mobileNumber,
        'purpose': purpose,
        'otp': otp,
      });
      return res.data['data']['verified'] == true;
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<UserModel> registerOwner(Map<String, dynamic> payload) async {
    try {
      final res = await dio.post('/auth/register/owner', data: payload);
      return await _handleAuthSuccess(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<UserModel> registerWorker(Map<String, dynamic> payload) async {
    try {
      final res = await dio.post('/auth/register/worker', data: payload);
      return await _handleAuthSuccess(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<UserModel> login({
    required String mobileNumber,
    required String password,
    required String expectedRole,
  }) async {
    try {
      final res = await dio.post('/auth/login', data: {
        'mobileNumber': mobileNumber,
        'password': password,
        'expectedRole': expectedRole,
      });
      return await _handleAuthSuccess(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<UserModel?> restoreSession() async {
    final result = await restoreSessionDetailed();
    return result.user;
  }

  Future<SessionRestoreResult> restoreSessionDetailed() async {
    final token = await tokenStorage.getAccessToken();
    final refreshToken = await tokenStorage.getRefreshToken();
    final savedRole = await tokenStorage.getSavedRole();

    if ((token == null || token.isEmpty) && (refreshToken == null || refreshToken.isEmpty)) {
      return const SessionRestoreResult(status: SessionRestoreStatus.unauthenticated);
    }

    final isRemote = AppConfig.environment != AppEnvironment.development ||
        AppConfig.hasCustomBaseUrl ||
        dio.options.baseUrl.startsWith('https://');
    final requestTimeout = Duration(seconds: isRemote ? 75 : 15);
    final maxAttempts = isRemote ? 2 : 1;

    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        final res = await dio.get('/users/me').timeout(requestTimeout);
        final user = UserModel.fromJson(res.data['data'] as Map<String, dynamic>);
        return SessionRestoreResult(
          status: SessionRestoreStatus.authenticated,
          user: user,
          previousRole: user.role,
        );
      } on DioException catch (e) {
        final statusCode = e.response?.statusCode;
        if (statusCode == 401 || statusCode == 403) {
          await tokenStorage.clear();
          return SessionRestoreResult(
            status: SessionRestoreStatus.sessionExpired,
            previousRole: savedRole,
            errorMessage: 'Session expired. Please sign in again.',
          );
        }
        final isTransientWakeError = statusCode == 502 ||
            statusCode == 503 ||
            statusCode == 504 ||
            e.type == DioExceptionType.connectionError;
        if (attempt < maxAttempts && isTransientWakeError) {
          await Future<void>.delayed(const Duration(seconds: 3));
          continue;
        }
        return SessionRestoreResult(
          status: SessionRestoreStatus.networkError,
          previousRole: savedRole,
          errorMessage: AppException.fromDioError(e).message,
        );
      } on TimeoutException {
        return SessionRestoreResult(
          status: SessionRestoreStatus.networkError,
          previousRole: savedRole,
          errorMessage: isRemote
              ? 'Server is taking longer than usual to wake up. Please tap Retry.'
              : 'Connection timed out while checking your session.',
        );
      } catch (e) {
        return SessionRestoreResult(
          status: SessionRestoreStatus.networkError,
          previousRole: savedRole,
          errorMessage: e.toString(),
        );
      }
    }

    return SessionRestoreResult(
      status: SessionRestoreStatus.networkError,
      previousRole: savedRole,
      errorMessage: 'Unable to reach Cateringzy server. Please tap Retry.',
    );
  }

  Future<void> logout() async {
    try {
      await dio.post('/auth/logout');
    } catch (_) {
      // Clear local session regardless
    } finally {
      await tokenStorage.clear();
    }
  }

  Future<Map<String, dynamic>> forgotPassword(String mobileNumber) async {
    try {
      final res = await dio.post('/auth/forgot-password', data: {
        'mobileNumber': mobileNumber,
      });
      return Map<String, dynamic>.from(res.data['data'] as Map);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<WhatsappCapabilities> getWhatsappCapabilities() async {
    try {
      final res = await dio.get('/auth/whatsapp/config');
      return WhatsappCapabilities.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<WhatsappChallengeStart> startWhatsappVerification({
    required String mobileNumber,
    String? countryCode,
    required String purpose,
    String? pendingSessionId,
    bool consentAccepted = true,
  }) async {
    try {
      final res = await dio.post('/auth/whatsapp/start', data: {
        'mobileNumber': mobileNumber,
        if (countryCode != null && countryCode.isNotEmpty) 'countryCode': countryCode,
        'purpose': purpose,
        if (pendingSessionId != null && pendingSessionId.isNotEmpty)
          'pendingSessionId': pendingSessionId,
        'consentAccepted': consentAccepted,
      });
      return WhatsappChallengeStart.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<WhatsappChallengeStatus> pollWhatsappVerificationStatus({
    required String challengeId,
    required String statusToken,
  }) async {
    try {
      final res = await dio.get(
        '/auth/whatsapp/status/$challengeId',
        options: Options(headers: {'Authorization': 'Bearer $statusToken'}),
      );
      return WhatsappChallengeStatus.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<bool> completeWhatsappVerification({
    required String challengeId,
    required String sessionToken,
  }) async {
    try {
      final res = await dio.post('/auth/whatsapp/complete', data: {
        'challengeId': challengeId,
        'sessionToken': sessionToken,
      });
      return res.data['data']['verified'] == true;
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> resetPassword({
    required String mobileNumber,
    String? otp,
    String? whatsappChallengeId,
    String? whatsappSessionToken,
    required String newPassword,
  }) async {
    try {
      await dio.post('/auth/reset-password', data: {
        'mobileNumber': mobileNumber,
        if (otp != null && otp.isNotEmpty) 'otp': otp,
        if (whatsappChallengeId != null && whatsappChallengeId.isNotEmpty)
          'whatsappChallengeId': whatsappChallengeId,
        if (whatsappSessionToken != null && whatsappSessionToken.isNotEmpty)
          'whatsappSessionToken': whatsappSessionToken,
        'newPassword': newPassword,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      await dio.post('/auth/change-password', data: {
        'currentPassword': currentPassword,
        'newPassword': newPassword,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<List<SessionItemModel>> getSessions() async {
    try {
      final res = await dio.get('/users/sessions');
      final list = res.data['data'] as List<dynamic>;
      return list
          .map((e) => SessionItemModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> revokeSession(String sessionId) async {
    try {
      await dio.delete('/users/sessions/$sessionId');
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> deactivateAccount({required String password, String? reason}) async {
    try {
      await dio.post('/auth/deactivate', data: {
        'password': password,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });
      await tokenStorage.clear();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<UserModel> _handleAuthSuccess(Map<String, dynamic> data) async {
    final user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
    await tokenStorage.saveTokens(
      accessToken: data['accessToken'].toString(),
      refreshToken: data['refreshToken'].toString(),
      role: user.role,
    );
    return user;
  }
}

