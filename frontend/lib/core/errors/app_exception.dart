import 'package:dio/dio.dart';

class AppException implements Exception {
  final String message;
  final int? statusCode;
  final Map<String, dynamic>? details;

  const AppException({
    required this.message,
    this.statusCode,
    this.details,
  });

  factory AppException.fromDioError(DioException error) {
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.sendTimeout) {
      return const AppException(
        message: 'Connection timed out. Please check your internet connection.',
      );
    }

    if (error.type == DioExceptionType.connectionError) {
      return const AppException(
        message: 'Unable to reach Cateringzy server. Please try again.',
      );
    }

    final response = error.response;
    if (response != null) {
      final statusCode = response.statusCode;
      final data = response.data;
      if (data is Map<String, dynamic>) {
        final rawMsg = data['message'];
        final msg = rawMsg is List
            ? rawMsg.map((e) => e.toString()).join(', ')
            : (rawMsg?.toString() ?? 'Request failed ($statusCode)');
        return AppException(
          message: msg,
          statusCode: statusCode,
          details: data,
        );
      }
      if (statusCode == 502 || statusCode == 503 || statusCode == 504) {
        return AppException(
          message:
              'Cateringzy server is waking up or temporarily unavailable ($statusCode). Please try again in a few seconds.',
          statusCode: statusCode,
        );
      }
      return AppException(
        message: 'Server error ($statusCode)',
        statusCode: statusCode,
      );
    }

    return AppException(
      message: error.message ?? 'An unexpected network error occurred',
    );
  }

  @override
  String toString() => message;
}

