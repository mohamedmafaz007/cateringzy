import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/errors/app_exception.dart';
import '../../core/network/dio_client.dart';
import '../models/event_models.dart';
import '../models/user_models.dart';

final ownerRepositoryProvider = Provider<OwnerRepository>((ref) {
  return OwnerRepository(ref.watch(dioProvider));
});

class OwnerRepository {
  final Dio dio;
  OwnerRepository(this.dio);

  Future<Map<String, dynamic>> getDashboard() async {
    try {
      final res = await dio.get('/owner/dashboard');
      return Map<String, dynamic>.from(res.data['data'] as Map);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<OwnerProfileModel> getProfile() async {
    try {
      final res = await dio.get('/owner/profile');
      return OwnerProfileModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<OwnerProfileModel> updateProfile(Map<String, dynamic> payload) async {
    try {
      final res = await dio.patch('/owner/profile', data: payload);
      return OwnerProfileModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<List<EventModel>> getMyEvents({String? tab}) async {
    try {
      final res = await dio.get('/events/owner/my-events', queryParameters: {
        if (tab != null) 'tab': tab,
      });
      final list = res.data['data'] as List<dynamic>;
      return list.map((e) => EventModel.fromJson(e as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> getEventById(String eventId) async {
    try {
      final res = await dio.get('/events/owner/$eventId');
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> createEvent(Map<String, dynamic> payload) async {
    try {
      final res = await dio.post('/events', data: payload);
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> updateEvent(String eventId, Map<String, dynamic> payload) async {
    try {
      final res = await dio.patch('/events/$eventId', data: payload);
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> publishEvent(String eventId) async {
    try {
      final res = await dio.post('/events/$eventId/publish');
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> togglePause(String eventId) async {
    try {
      final res = await dio.post('/events/$eventId/pause');
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> markOngoing(String eventId) async {
    try {
      final res = await dio.post('/events/$eventId/ongoing');
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> cancelEvent(String eventId, String reason) async {
    try {
      final res = await dio.post('/events/$eventId/cancel', data: {'reason': reason});
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<EventModel> duplicateEvent(String eventId) async {
    try {
      final res = await dio.post('/events/$eventId/duplicate');
      return EventModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getEventApplications(String eventId, {String? status}) async {
    try {
      final res = await dio.get('/applications/events/$eventId', queryParameters: {
        if (status != null) 'status': status,
      });
      final data = res.data['data'] as Map<String, dynamic>;
      final apps = (data['applications'] as List<dynamic>)
          .map((e) => EventApplicationModel.fromJson(e as Map<String, dynamic>))
          .toList();
      return {
        'eventSummary': data['eventSummary'],
        'applications': apps,
      };
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> acceptApplication(String applicationId) async {
    try {
      await dio.post('/applications/$applicationId/accept');
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> rejectApplication(String applicationId, {String? reason}) async {
    try {
      await dio.post('/applications/$applicationId/reject', data: {
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getAttendance(String eventId) async {
    try {
      final res = await dio.get('/attendance/events/$eventId');
      final data = res.data['data'] as Map<String, dynamic>;
      final workers = (data['workers'] as List<dynamic>)
          .map((e) => AttendanceWorkerModel.fromJson(e as Map<String, dynamic>))
          .toList();
      return {
        'event': data['event'],
        'summary': data['summary'],
        'workers': workers,
      };
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> markAttendance({
    required String eventId,
    required String workerProfileId,
    required String status,
    String? notes,
  }) async {
    try {
      await dio.patch(
        '/attendance/events/$eventId/workers/$workerProfileId',
        data: {
          'status': status,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        },
      );
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> completeEvent(String eventId, {bool confirmIncomplete = false}) async {
    try {
      await dio.post(
        '/attendance/events/$eventId/complete',
        data: {'confirmIncomplete': confirmIncomplete},
      );
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }
}

