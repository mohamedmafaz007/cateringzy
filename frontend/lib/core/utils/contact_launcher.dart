import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

class ContactLauncher {
  ContactLauncher._();

  static Future<void> callNumber(BuildContext context, String phone) async {
    final clean = phone.replaceAll(RegExp(r'[^0-9+]'), '');
    if (clean.isEmpty) return;
    final uri = Uri(scheme: 'tel', path: clean);
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open phone dialer')),
      );
    }
  }

  static Future<void> openWhatsApp(
    BuildContext context, {
    required String phone,
    required String message,
  }) async {
    final digitsOnly = phone.replaceAll(RegExp(r'[^0-9]'), '');
    if (digitsOnly.isEmpty) return;
    final waPhone = digitsOnly.length == 10 ? '91$digitsOnly' : digitsOnly;
    final encodedText = Uri.encodeComponent(message);

    if (!kIsWeb) {
      final nativeUri = Uri.parse('whatsapp://send?phone=$waPhone&text=$encodedText');
      if (await canLaunchUrl(nativeUri)) {
        final ok = await launchUrl(nativeUri, mode: LaunchMode.externalApplication);
        if (ok) return;
      }
    }

    final webUri = Uri.parse('https://wa.me/$waPhone?text=$encodedText');
    if (!await launchUrl(webUri, mode: LaunchMode.externalApplication)) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open WhatsApp')),
        );
      }
    }
  }

  static Future<void> openMapsDirections(
    BuildContext context, {
    double? latitude,
    double? longitude,
    required String addressQuery,
  }) async {
    final hasCoords = latitude != null && longitude != null;
    final destination = hasCoords
        ? '$latitude,$longitude'
        : Uri.encodeComponent(addressQuery.trim());

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android && hasCoords) {
      final geoUri = Uri.parse(
        'geo:$latitude,$longitude?q=$latitude,$longitude(${Uri.encodeComponent(addressQuery.trim())})',
      );
      if (await canLaunchUrl(geoUri)) {
        final ok = await launchUrl(geoUri, mode: LaunchMode.externalApplication);
        if (ok) return;
      }
    }

    final mapsUri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1&destination=$destination',
    );
    var launched = await launchUrl(
      mapsUri,
      mode: LaunchMode.externalApplication,
    );
    if (!launched) {
      launched = await launchUrl(mapsUri, mode: LaunchMode.platformDefault);
    }
    if (!launched && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open maps application')),
      );
    }
  }
}

