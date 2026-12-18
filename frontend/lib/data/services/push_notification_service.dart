import 'dart:io';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../repositories/shared_repository.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
  } catch (_) {
    // Firebase optional until google-services.json / GoogleService-Info.plist is added
  }
}

final pushNotificationServiceProvider = Provider<PushNotificationService>((ref) {
  return PushNotificationService(ref.watch(sharedRepositoryProvider));
});

class PushNotificationService {
  final SharedRepository _sharedRepository;
  bool _initialized = false;

  PushNotificationService(this._sharedRepository);

  Future<void> init({
    required void Function(Map<String, dynamic> data) onNotificationTap,
    required void Function(String title, String body, Map<String, dynamic> data)
        onForegroundMessage,
  }) async {
    if (_initialized || kIsWeb) return;

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      await messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        final platform = Platform.isIOS ? 'IOS' : 'ANDROID';
        await _sharedRepository.registerDeviceToken(token: token, platform: platform);
      }

      messaging.onTokenRefresh.listen((newToken) async {
        final platform = Platform.isIOS ? 'IOS' : 'ANDROID';
        await _sharedRepository.registerDeviceToken(token: newToken, platform: platform);
      });

      FirebaseMessaging.onMessage.listen((msg) {
        final title = msg.notification?.title ?? 'Cateringzy';
        final body = msg.notification?.body ?? '';
        onForegroundMessage(title, body, msg.data);
      });

      FirebaseMessaging.onMessageOpenedApp.listen((msg) {
        onNotificationTap(msg.data);
      });

      final initialMsg = await messaging.getInitialMessage();
      if (initialMsg != null) {
        onNotificationTap(initialMsg.data);
      }

      _initialized = true;
    } catch (_) {
      // Gracefully skip if Firebase config files are not yet added by the user;
      // In-app PostgreSQL notifications remain 100% functional.
    }
  }
}

