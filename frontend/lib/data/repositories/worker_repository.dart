import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/errors/app_exception.dart';
import '../../core/network/dio_client.dart';
import '../models/event_models.dart';
import '../models/user_models.dart';

final workerRepositoryProvider = Provider<WorkerRepository>((ref) {
  return WorkerRepository(ref.watch(dioProvider));
});

class WorkerRepository {
  final Dio dio;
  WorkerRepository(this.dio);

  Future<Map<String, dynamic>> getDashboard() async {
    try {
      final res = await dio.get('/worker/dashboard');
      return Map<String, dynamic>.from(res.data['data'] as Map);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<WorkerProfileModel> getProfile() async {
    try {
      final res = await dio.get('/worker/profile');
      return WorkerProfileModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<WorkerProfileModel> updateProfile(Map<String, dynamic> payload) async {
    try {
      final res = await dio.patch('/worker/profile', data: payload);
      return WorkerProfileModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<List<EventModel>> discoverEvents(Map<String, dynamic> filters) async {
    try {
      final clean = <String, dynamic>{};
      filters.forEach((key, value) {
        if (value != null && value.toString().trim().isNotEmpty) {
          clean[key] = value;
        }
      });
      final res = await dio.get('/events/discover', queryParameters: clean);
      final list = res.data['data']['items'] as List<dynamic>;
      return list.map((e) => EventModel.fromJson(e as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> getEventDetails(String eventId, {double? lat, double? lng}) async {
    try {
      final res = await dio.get('/events/$eventId', queryParameters: {
        if (lat != null) 'lat': lat,
        if (lng != null) 'lng': lng,
      });
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> applyForEvent(
    String eventId, {
    String? coverNote,
    String? appliedRoleSlug,
    String? appliedRoleName,
  }) async {
    try {
      await dio.post('/applications/events/$eventId/apply', data: {
        if (appliedRoleSlug != null && appliedRoleSlug.trim().isNotEmpty)
          'appliedRoleSlug': appliedRoleSlug.trim(),
        if (appliedRoleName != null && appliedRoleName.trim().isNotEmpty)
          'appliedRoleName': appliedRoleName.trim(),
        if (coverNote != null && coverNote.trim().isNotEmpty) 'coverNote': coverNote.trim(),
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> withdrawPending(String applicationId, {String? reason}) async {
    try {
      await dio.post('/applications/$applicationId/withdraw', data: {
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> cancelAccepted(String applicationId, {required String reason}) async {
    try {
      await dio.post('/applications/$applicationId/cancel-accepted', data: {
        'reason': reason,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<List<EventApplicationModel>> getMyWork({String? tab}) async {
    try {
      final res = await dio.get('/applications/my-work', queryParameters: {
        if (tab != null) 'tab': tab,
      });
      final list = res.data['data'] as List<dynamic>;
      return list
          .map((e) => EventApplicationModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }
}

