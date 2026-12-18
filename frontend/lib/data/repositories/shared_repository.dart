import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/errors/app_exception.dart';
import '../../core/utils/json_parser.dart';
import '../../core/network/dio_client.dart';
import '../models/event_models.dart';
import '../models/user_models.dart';

final sharedRepositoryProvider = Provider<SharedRepository>((ref) {
  return SharedRepository(ref.watch(dioProvider));
});

class SharedRepository {
  final Dio dio;
  SharedRepository(this.dio);

  Future<({List<CategoryItem> eventCategories, List<CategoryItem> workerCategories})>
      getCategories() async {
    try {
      final res = await dio.get('/events/categories');
      final data = res.data['data'] as Map<String, dynamic>;
      final eventCats = (data['eventCategories'] as List<dynamic>)
          .map((e) => CategoryItem.fromJson(e as Map<String, dynamic>))
          .toList();
      final workerCats = (data['workerCategories'] as List<dynamic>)
          .map((e) => CategoryItem.fromJson(e as Map<String, dynamic>))
          .toList();
      return (eventCategories: eventCats, workerCategories: workerCats);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<CategoryItem> createCustomWorkerCategory(String name) async {
    try {
      final res = await dio.post('/events/worker-categories', data: {'name': name.trim()});
      return CategoryItem.fromJson(res.data['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<String> uploadProfileImage(XFile file) async {
    try {
      final bytes = await file.readAsBytes();
      final filename = file.name.isNotEmpty ? file.name : 'profile.jpg';
      final formData = FormData.fromMap({
        'file': MultipartFile.fromBytes(bytes, filename: filename),
      });
      final res = await dio.post(
        '/uploads/profile-image',
        data: formData,
        options: Options(contentType: 'multipart/form-data'),
      );
      return res.data['data']['url'].toString();
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<({List<NotificationItemModel> items, int unreadCount})> getNotifications({
    int page = 1,
  }) async {
    try {
      final res = await dio.get('/notifications', queryParameters: {'page': page, 'limit': 30});
      final data = res.data['data'] as Map<String, dynamic>;
      final items = (data['items'] as List<dynamic>)
          .map((e) => NotificationItemModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final unread = JsonParser.toInt(data['unreadCount']);
      return (items: items, unreadCount: unread);
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> markNotificationRead(String id) async {
    try {
      await dio.patch('/notifications/$id/read');
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> markAllNotificationsRead() async {
    try {
      await dio.patch('/notifications/read-all');
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }

  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  }) async {
    try {
      await dio.post('/notifications/device-token', data: {
        'token': token,
        'platform': platform,
      });
    } catch (_) {
      // Ignore silent background device token registration error
    }
  }

  Future<void> submitReport({
    required String targetType,
    String? targetUserId,
    String? targetEventId,
    required String reason,
    String? details,
  }) async {
    try {
      await dio.post('/reports', data: {
        'targetType': targetType,
        if (targetUserId != null) 'targetUserId': targetUserId,
        if (targetEventId != null) 'targetEventId': targetEventId,
        'reason': reason,
        if (details != null && details.isNotEmpty) 'details': details,
      });
    } on DioException catch (e) {
      throw AppException.fromDioError(e);
    }
  }
}

