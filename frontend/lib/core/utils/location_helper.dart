import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../config/app_config.dart';
import '../l10n/app_l10n.dart';

enum LocationFetchStatus {
  success,
  serviceDisabled,
  permissionDenied,
  permissionDeniedForever,
  failed,
}

class LocationResult {
  final double latitude;
  final double longitude;
  final String? area;
  final String? city;
  final String? state;
  final String? postalCode;
  final String? fullAddress;
  final String? displayLocation;

  const LocationResult(
    this.latitude,
    this.longitude, {
    this.area,
    this.city,
    this.state,
    this.postalCode,
    this.fullAddress,
    this.displayLocation,
  });

  String? get bestLabel {
    for (final candidate in [displayLocation, area, city, fullAddress]) {
      final clean = candidate?.trim();
      if (clean != null && clean.isNotEmpty) return clean;
    }
    return null;
  }

  LocationResult copyWith({
    double? latitude,
    double? longitude,
    String? area,
    String? city,
    String? state,
    String? postalCode,
    String? fullAddress,
    String? displayLocation,
  }) {
    return LocationResult(
      latitude ?? this.latitude,
      longitude ?? this.longitude,
      area: area ?? this.area,
      city: city ?? this.city,
      state: state ?? this.state,
      postalCode: postalCode ?? this.postalCode,
      fullAddress: fullAddress ?? this.fullAddress,
      displayLocation: displayLocation ?? this.displayLocation,
    );
  }
}

class LocationFetchResponse {
  final LocationFetchStatus status;
  final LocationResult? location;

  const LocationFetchResponse({
    required this.status,
    this.location,
  });

  bool get isSuccess => status == LocationFetchStatus.success && location != null;
}

class LocationHelper {
  LocationHelper._();

  @visibleForTesting
  static Future<LocationFetchResponse> Function({Dio? dio})? debugOverrideFetcher;

  @visibleForTesting
  static Future<List<LocationResult>> Function(String query, {Dio? dio})?
      debugOverridePlaceSearcher;

  static Future<LocationResult?> getCurrentCoordinates({Dio? dio}) async {
    final res = await fetchCurrentLocation(dio: dio);
    return res.location;
  }

  static Future<LocationFetchResponse> fetchCurrentLocation({
    Dio? dio,
    bool resolveMapAddress = true,
  }) async {
    if (debugOverrideFetcher != null) {
      return debugOverrideFetcher!(dio: dio);
    }

    try {
      if (!kIsWeb) {
        final serviceEnabled = await Geolocator.isLocationServiceEnabled()
            .timeout(const Duration(seconds: 3), onTimeout: () => true);
        if (!serviceEnabled) {
          return const LocationFetchResponse(status: LocationFetchStatus.serviceDisabled);
        }
      }

      var permission = await Geolocator.checkPermission()
          .timeout(const Duration(seconds: 3), onTimeout: () => LocationPermission.denied);
      if (permission == LocationPermission.deniedForever) {
        return const LocationFetchResponse(
          status: LocationFetchStatus.permissionDeniedForever,
        );
      }

      if (!kIsWeb && permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission()
            .timeout(const Duration(seconds: 15), onTimeout: () => LocationPermission.denied);
        if (permission == LocationPermission.denied) {
          return const LocationFetchResponse(status: LocationFetchStatus.permissionDenied);
        }
        if (permission == LocationPermission.deniedForever) {
          return const LocationFetchResponse(
            status: LocationFetchStatus.permissionDeniedForever,
          );
        }
      }

      Position? pos;
      try {
        const settings = LocationSettings(
          accuracy: kIsWeb ? LocationAccuracy.medium : LocationAccuracy.high,
          timeLimit: Duration(seconds: 8),
        );
        pos = await Geolocator.getCurrentPosition(locationSettings: settings)
            .timeout(const Duration(seconds: 8));
      } on PermissionDeniedException {
        return const LocationFetchResponse(status: LocationFetchStatus.permissionDenied);
      } catch (_) {
        if (!kIsWeb) {
          try {
            pos = await Geolocator.getLastKnownPosition()
                .timeout(const Duration(seconds: 2));
          } catch (_) {}
        }
      }

      if (pos == null) {
        return const LocationFetchResponse(status: LocationFetchStatus.failed);
      }

      final result = resolveMapAddress
          ? await resolveAddress(
              latitude: pos.latitude,
              longitude: pos.longitude,
              dio: dio,
            )
          : LocationResult(pos.latitude, pos.longitude);

      return LocationFetchResponse(
        status: LocationFetchStatus.success,
        location: result,
      );
    } catch (_) {
      return const LocationFetchResponse(status: LocationFetchStatus.failed);
    }
  }

  static Future<LocationResult> resolveAddress({
    required double latitude,
    required double longitude,
    Dio? dio,
  }) async {
    try {
      final client = dio ??
          Dio(
            BaseOptions(
              baseUrl: AppConfig.apiBaseUrl,
              connectTimeout: const Duration(seconds: 4),
              receiveTimeout: const Duration(seconds: 5),
            ),
          );
      final res = await client
          .get(
            '/location/reverse',
            queryParameters: {'lat': latitude, 'lng': longitude},
          )
          .timeout(const Duration(seconds: 5));
      final payload = res.data is Map ? (res.data['data'] ?? res.data) : null;
      if (payload is Map) {
        return LocationResult(
          latitude,
          longitude,
          area: _nonEmpty(payload['area']),
          city: _nonEmpty(payload['city']),
          state: _nonEmpty(payload['state']),
          postalCode: _nonEmpty(payload['postalCode']),
          fullAddress: _nonEmpty(payload['fullAddress']),
          displayLocation: _nonEmpty(payload['displayLocation']),
        );
      }
    } catch (_) {
      // Never block GPS coordinate capture if reverse-geocoding network lookup fails
    }
    return LocationResult(latitude, longitude);
  }

  static Future<List<LocationResult>> searchPlaces(
    String query, {
    Dio? dio,
  }) async {
    final trimmed = query.trim();
    if (trimmed.length < 2) return const [];
    if (debugOverridePlaceSearcher != null) {
      return debugOverridePlaceSearcher!(trimmed, dio: dio);
    }
    try {
      final client = dio ??
          Dio(
            BaseOptions(
              baseUrl: AppConfig.apiBaseUrl,
              connectTimeout: const Duration(seconds: 5),
              receiveTimeout: const Duration(seconds: 6),
            ),
          );
      final res = await client
          .get(
            '/location/search',
            queryParameters: {'q': trimmed},
          )
          .timeout(const Duration(seconds: 6));
      final list = res.data is Map ? (res.data['data'] ?? res.data) : res.data;
      if (list is! List) return const [];
      return list
          .whereType<Map>()
          .map((item) {
            final lat = (item['latitude'] as num?)?.toDouble();
            final lng = (item['longitude'] as num?)?.toDouble();
            if (lat == null || lng == null) return null;
            return LocationResult(
              lat,
              lng,
              area: _nonEmpty(item['area']),
              city: _nonEmpty(item['city']),
              state: _nonEmpty(item['state']),
              postalCode: _nonEmpty(item['postalCode']),
              fullAddress: _nonEmpty(item['fullAddress']) ?? _nonEmpty(item['displayName']),
              displayLocation: _nonEmpty(item['displayLocation']) ?? _nonEmpty(item['displayName']),
            );
          })
          .whereType<LocationResult>()
          .toList();
    } catch (_) {
      return const [];
    }
  }

  static void showLocationError(
    BuildContext context,
    LocationFetchStatus status, {
    String? customFallback,
    VoidCallback? onPickOnMap,
  }) {
    String message;
    var showSettings = false;
    switch (status) {
      case LocationFetchStatus.serviceDisabled:
        message = context.tr(
          'Location services (GPS) are turned off. Enable GPS or pick on the map.',
          'இருப்பிட சேவை (GPS) முடக்கப்பட்டுள்ளது. GPS இயக்கவும் அல்லது வரைபடத்தில் தேர்வு செய்யவும்.',
        );
        showSettings = !kIsWeb;
      case LocationFetchStatus.permissionDenied:
        message = customFallback ??
            context.tr(
              'Location permission denied. Allow access or pick on the map.',
              'இருப்பிட அனுமதி மறுக்கப்பட்டது. அனுமதி அளிக்கவும் அல்லது வரைபடத்தில் தேர்வு செய்யவும்.',
            );
      case LocationFetchStatus.permissionDeniedForever:
        message = context.tr(
          'Location permission blocked. Enable it in Settings or pick on the map.',
          'இருப்பிட அனுமதி தடுக்கப்பட்டுள்ளது. அமைப்புகளில் இயக்கவும் அல்லது வரைபடத்தில் தேர்வு செய்யவும்.',
        );
        showSettings = !kIsWeb;
      case LocationFetchStatus.failed:
      case LocationFetchStatus.success:
        message = customFallback ??
            context.tr(
              'GPS could not get a fix right now. Pick your location on the map instead.',
              'இப்போது GPS இருப்பிடத்தைப் பெற முடியவில்லை. வரைபடத்தில் இடத்தைத் தேர்வு செய்யவும்.',
            );
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        action: onPickOnMap != null
            ? SnackBarAction(
                label: context.tr('Pick on Map', 'வரைபடம்'),
                onPressed: onPickOnMap,
              )
            : (showSettings
                ? SnackBarAction(
                    label: context.tr('Settings', 'அமைப்புகள்'),
                    onPressed: () {
                      if (status == LocationFetchStatus.serviceDisabled) {
                        Geolocator.openLocationSettings();
                      } else {
                        Geolocator.openAppSettings();
                      }
                    },
                  )
                : null),
      ),
    );
  }

  static String? _nonEmpty(dynamic raw) {
    final clean = raw?.toString().trim();
    if (clean == null || clean.isEmpty) return null;
    return clean;
  }
}
