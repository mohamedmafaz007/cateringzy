import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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

    try {
      final res = await dio
          .get('/users/me')
          .timeout(const Duration(seconds: 12));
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
      return SessionRestoreResult(
        status: SessionRestoreStatus.networkError,
        previousRole: savedRole,
        errorMessage: AppException.fromDioError(e).message,
      );
    } on TimeoutException {
      return SessionRestoreResult(
        status: SessionRestoreStatus.networkError,
        previousRole: savedRole,
        errorMessage: 'Connection timed out while checking your session.',
      );
    } catch (e) {
      return SessionRestoreResult(
        status: SessionRestoreStatus.networkError,
        previousRole: savedRole,
        errorMessage: e.toString(),
      );
    }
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

  Future<void> resetPassword({
    required String mobileNumber,
    required String otp,
    required String newPassword,
  }) async {
    try {
      await dio.post('/auth/reset-password', data: {
        'mobileNumber': mobileNumber,
        'otp': otp,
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

