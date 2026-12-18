import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../constants/app_constants.dart';
import '../l10n/app_l10n.dart';
import '../utils/location_helper.dart';

Future<LocationResult?> showMapLocationPickerSheet({
  required BuildContext context,
  required Dio dio,
  double? initialLatitude,
  double? initialLongitude,
  String? title,
}) {
  return showModalBottomSheet<LocationResult>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _MapLocationPickerSheet(
      dio: dio,
      initialLatitude: initialLatitude,
      initialLongitude: initialLongitude,
      title: title,
    ),
  );
}

class _MapLocationPickerSheet extends StatefulWidget {
  final Dio dio;
  final double? initialLatitude;
  final double? initialLongitude;
  final String? title;

  const _MapLocationPickerSheet({
    required this.dio,
    this.initialLatitude,
    this.initialLongitude,
    this.title,
  });

  @override
  State<_MapLocationPickerSheet> createState() => _MapLocationPickerSheetState();
}

class _MapLocationPickerSheetState extends State<_MapLocationPickerSheet> {
  static const LatLng _defaultIndiaCenter = LatLng(9.9252, 78.1198);

  final MapController _mapController = MapController();
  final TextEditingController _searchCtrl = TextEditingController();
  Timer? _searchDebounce;

  late LatLng _selectedPin;
  LocationResult? _resolved;
  List<LocationResult> _searchResults = [];
  bool _resolving = false;
  bool _fetchingGps = false;
  bool _searching = false;

  @override
  void initState() {
    super.initState();
    if (widget.initialLatitude != null && widget.initialLongitude != null) {
      _selectedPin = LatLng(widget.initialLatitude!, widget.initialLongitude!);
      _resolvePin(_selectedPin);
    } else {
      _selectedPin = _defaultIndiaCenter;
      _fetchLiveGps(autoTriggered: true);
    }
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchCtrl.dispose();
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _fetchLiveGps({bool autoTriggered = false}) async {
    setState(() => _fetchingGps = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: widget.dio);
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        final nextPin = LatLng(loc.latitude, loc.longitude);
        setState(() {
          _selectedPin = nextPin;
          _resolved = loc;
          _searchResults = [];
        });
        _mapController.move(nextPin, 16.0);
      } else if (!autoTriggered) {
        LocationHelper.showLocationError(context, res.status);
      } else {
        _resolvePin(_selectedPin);
      }
    } finally {
      if (mounted) setState(() => _fetchingGps = false);
    }
  }

  Future<void> _resolvePin(LatLng pin) async {
    setState(() {
      _selectedPin = pin;
      _resolving = true;
    });
    try {
      final resolved = await LocationHelper.resolveAddress(
        latitude: pin.latitude,
        longitude: pin.longitude,
        dio: widget.dio,
      );
      if (!mounted) return;
      setState(() {
        _resolved = resolved;
      });
    } finally {
      if (mounted) setState(() => _resolving = false);
    }
  }

  void _onSearchChanged(String val) {
    _searchDebounce?.cancel();
    final trimmed = val.trim();
    if (trimmed.length < 2) {
      setState(() {
        _searchResults = [];
        _searching = false;
      });
      return;
    }
    _searchDebounce = Timer(const Duration(milliseconds: 400), () async {
      setState(() => _searching = true);
      final items = await LocationHelper.searchPlaces(trimmed, dio: widget.dio);
      if (!mounted) return;
      setState(() {
        _searchResults = items;
        _searching = false;
      });
    });
  }

  void _selectSearchResult(LocationResult item) {
    FocusScope.of(context).unfocus();
    final pin = LatLng(item.latitude, item.longitude);
    setState(() {
      _selectedPin = pin;
      _resolved = item;
      _searchResults = [];
      _searchCtrl.clear();
    });
    _mapController.move(pin, 16.0);
  }

  @override
  Widget build(BuildContext context) {
    final screenH = MediaQuery.of(context).size.height;
    final resolvedLabel = _resolved?.bestLabel ??
        context.tr(
          'Tap the map or press GPS to select a location',
          'வரைபடத்தைத் தட்டவும் அல்லது GPS-ஐ அழுத்தவும்',
        );
    final subtitleText = _resolved?.fullAddress;

    return Container(
      height: screenH * 0.86,
      decoration: const BoxDecoration(
        color: AppColors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        children: [
          const SizedBox(height: 10),
          Container(
            width: 42,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey.shade300,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 12, 8),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.primaryGreenLight,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(
                    Icons.map_rounded,
                    color: AppColors.primaryGreen,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.title ??
                            context.tr(
                              'Pin Location from Map',
                              'வரைபடத்தில் இடத்தைத் தேர்ந்தெடுக்கவும்',
                            ),
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: AppColors.textDark,
                        ),
                      ),
                      Text(
                        context.tr(
                          'Tap map to move pin or use live GPS',
                          'பின் நகர்த்த வரைபடத்தைத் தட்டவும் அல்லது GPS பயன்படுத்தவும்',
                        ),
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
            child: TextField(
              controller: _searchCtrl,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                hintText: context.tr(
                  'Search area, venue, or city...',
                  'பகுதி, இடம் அல்லது நகரத்தைத் தேடுங்கள்...',
                ),
                prefixIcon: const Icon(Icons.search_rounded, size: 20),
                suffixIcon: _searching
                    ? const Padding(
                        padding: EdgeInsets.all(12),
                        child: SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      )
                    : _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() => _searchResults = []);
                            },
                            icon: const Icon(Icons.clear_rounded, size: 18),
                          )
                        : null,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              ),
            ),
          ),
          Expanded(
            child: Stack(
              children: [
                ClipRRect(
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
                  child: FlutterMap(
                    mapController: _mapController,
                    options: MapOptions(
                      initialCenter: _selectedPin,
                      initialZoom: widget.initialLatitude != null ? 15.5 : 13.0,
                      onTap: (_, latLng) => _resolvePin(latLng),
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                        userAgentPackageName: 'com.cateringzy.cateringzy',
                      ),
                      MarkerLayer(
                        markers: [
                          Marker(
                            point: _selectedPin,
                            width: 48,
                            height: 48,
                            alignment: Alignment.topCenter,
                            child: const Icon(
                              Icons.location_on_rounded,
                              color: AppColors.primaryGreen,
                              size: 46,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                if (_searchResults.isNotEmpty)
                  Positioned(
                    top: 8,
                    left: 12,
                    right: 12,
                    child: Material(
                      elevation: 6,
                      borderRadius: BorderRadius.circular(14),
                      color: AppColors.white,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxHeight: 220),
                        child: ListView.separated(
                          shrinkWrap: true,
                          itemCount: _searchResults.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (_, idx) {
                            final item = _searchResults[idx];
                            return ListTile(
                              dense: true,
                              leading: const Icon(
                                Icons.place_outlined,
                                color: AppColors.primaryGreen,
                              ),
                              title: Text(
                                item.bestLabel ?? '',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w600),
                              ),
                              subtitle: item.fullAddress != null
                                  ? Text(
                                      item.fullAddress!,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 12),
                                    )
                                  : null,
                              onTap: () => _selectSearchResult(item),
                            );
                          },
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  right: 14,
                  bottom: 14,
                  child: FloatingActionButton.extended(
                    heroTag: 'map_picker_gps_fab',
                    backgroundColor: AppColors.white,
                    foregroundColor: AppColors.primaryGreen,
                    onPressed: _fetchingGps ? null : () => _fetchLiveGps(),
                    icon: _fetchingGps
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.my_location_rounded),
                    label: Text(
                      context.tr('Current GPS', 'தற்போதைய GPS'),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
            decoration: BoxDecoration(
              color: AppColors.white,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.06),
                  blurRadius: 12,
                  offset: const Offset(0, -3),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.pin_drop_rounded,
                      color: AppColors.primaryGreen,
                      size: 20,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _resolving
                          ? Text(
                              context.tr(
                                'Fetching address from map...',
                                'வரைபடத்திலிருந்து முகவரி பெறப்படுகிறது...',
                              ),
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: AppColors.textMuted,
                              ),
                            )
                          : Text(
                              resolvedLabel,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: AppColors.textDark,
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                    ),
                  ],
                ),
                if (subtitleText != null &&
                    subtitleText.isNotEmpty &&
                    subtitleText != resolvedLabel) ...[
                  const SizedBox(height: 4),
                  Padding(
                    padding: const EdgeInsets.only(left: 28),
                    child: Text(
                      subtitleText,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  onPressed: (_resolving || _fetchingGps)
                      ? null
                      : () {
                          final out = _resolved ??
                              LocationResult(
                                _selectedPin.latitude,
                                _selectedPin.longitude,
                              );
                          Navigator.of(context).pop(out);
                        },
                  icon: const Icon(Icons.check_circle_outline_rounded, size: 20),
                  label: Text(
                    context.tr(
                      'Confirm Map Location',
                      'வரைபட இடத்தை உறுதிசெய்',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
