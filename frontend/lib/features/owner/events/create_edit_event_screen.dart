import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/contact_launcher.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/map_location_picker.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/owner_repository.dart';
import '../../../data/repositories/shared_repository.dart';

class _RoleAllocationEntry {
  final String categoryName;
  final String categorySlug;
  final TextEditingController membersCtrl;
  final TextEditingController salaryCtrl;

  _RoleAllocationEntry({
    required this.categoryName,
    required this.categorySlug,
    required int initialMembers,
    required double initialSalary,
  })  : membersCtrl = TextEditingController(text: initialMembers.toString()),
        salaryCtrl = TextEditingController(text: initialSalary.toStringAsFixed(0));

  int get members => int.tryParse(membersCtrl.text.trim()) ?? 0;
  double get salary => double.tryParse(salaryCtrl.text.trim()) ?? 0;

  void dispose() {
    membersCtrl.dispose();
    salaryCtrl.dispose();
  }
}

class CreateEditEventScreen extends ConsumerStatefulWidget {
  final String? eventId;
  const CreateEditEventScreen({super.key, this.eventId});

  @override
  ConsumerState<CreateEditEventScreen> createState() => _CreateEditEventScreenState();
}

class _CreateEditEventScreenState extends ConsumerState<CreateEditEventScreen> {
  final _formKey = GlobalKey<FormState>();

  final _titleCtrl = TextEditingController();
  final _titleFocus = FocusNode();
  final _venueCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _addressFocus = FocusNode();
  final _cityCtrl = TextEditingController();
  final _stateCtrl = TextEditingController();
  final _postalCtrl = TextEditingController();
  final _workersCtrl = TextEditingController(text: '10');
  final _salaryCtrl = TextEditingController();
  final _instructionsCtrl = TextEditingController();

  double? _capturedLat;
  double? _capturedLng;

  DateTime _eventDate = DateTime.now().add(const Duration(days: 5));
  TimeOfDay _startTime = const TimeOfDay(hour: 17, minute: 0);
  TimeOfDay _endTime = const TimeOfDay(hour: 23, minute: 0);
  DateTime _closingDate = DateTime.now().add(const Duration(days: 3));

  String? _eventCategoryId;
  bool _categoryDropdownOpen = false;
  String _salaryBasis = 'PER_DAY';
  bool _foodAvailable = true;
  bool _uniformAvailable = false;
  bool _accommodationAvailable = false;
  final Set<String> _selectedWorkerCategories = {};
  final Map<String, _RoleAllocationEntry> _roleAllocations = {};

  List<CategoryItem> _eventCategories = [];
  List<CategoryItem> _workerCategories = [];
  bool _loadingInit = true;
  bool _saving = false;
  bool _fetchingGps = false;
  bool _searchingVenue = false;

  bool get _isEditing => widget.eventId != null;

  @override
  void initState() {
    super.initState();
    _titleFocus.addListener(() {
      if (_titleFocus.hasFocus && mounted) {
        setState(() => _categoryDropdownOpen = true);
      }
    });
    _initData();
  }

  Future<void> _initData() async {
    try {
      final cats = await ref.read(sharedRepositoryProvider).getCategories();
      _eventCategories = cats.eventCategories;
      _workerCategories = cats.workerCategories;
      if (_eventCategories.isNotEmpty) {
        _eventCategoryId = _eventCategories.first.id;
      }

      if (_isEditing) {
        final ev = await ref.read(ownerRepositoryProvider).getEventById(widget.eventId!);
        _titleCtrl.text = ev.title;
        _venueCtrl.text = ev.venueName;
        _addressCtrl.text = ev.address;
        _cityCtrl.text = ev.city;
        _stateCtrl.text = ev.state;
        _postalCtrl.text = ev.postalCode;
        _capturedLat = ev.latitude;
        _capturedLng = ev.longitude;
        _workersCtrl.text = ev.workersRequired.toString();
        _salaryCtrl.text = ev.salaryAmount.toStringAsFixed(0);
        _instructionsCtrl.text = ev.additionalInstructions ?? '';
        _eventDate = ev.eventDate;
        _closingDate = ev.applicationClosingDate;
        _startTime = _parseTime(ev.startTime);
        _endTime = _parseTime(ev.endTime);
        _eventCategoryId = ev.eventCategoryId ?? _eventCategoryId;
        _salaryBasis = ev.salaryBasis;
        _foodAvailable = ev.foodAvailable;
        _uniformAvailable = ev.uniformAvailable;
        _accommodationAvailable = ev.accommodationAvailable;

        if (ev.roleRequirements.isNotEmpty) {
          for (final r in ev.roleRequirements) {
            final alreadyListed = _workerCategories.any(
              (c) => c.slug == r.categorySlug || c.name.toLowerCase() == r.categoryName.toLowerCase(),
            );
            if (!alreadyListed) {
              _workerCategories = [
                ..._workerCategories,
                CategoryItem(
                  id: r.categorySlug,
                  name: r.categoryName,
                  slug: r.categorySlug,
                ),
              ];
            }
            _selectedWorkerCategories.add(r.categorySlug);
            _roleAllocations[r.categorySlug] = _RoleAllocationEntry(
              categoryName: r.categoryName,
              categorySlug: r.categorySlug,
              initialMembers: r.workersNeeded,
              initialSalary: r.salaryAmount,
            );
          }
          _syncTotalWorkersFromRoles();
        } else {
          final fallbackCount = ev.workerCategoriesNeeded.isNotEmpty
              ? (ev.workersRequired / ev.workerCategoriesNeeded.length).ceil().clamp(1, 500)
              : 1;
          for (final raw in ev.workerCategoriesNeeded) {
            final match = _workerCategories.where(
              (c) => c.slug == raw || c.name.toLowerCase() == raw.toLowerCase(),
            );
            final name = match.isNotEmpty ? match.first.name : raw;
            final slug = match.isNotEmpty ? match.first.slug : _toSlug(raw);
            _selectedWorkerCategories.add(slug);
            _roleAllocations[slug] = _RoleAllocationEntry(
              categoryName: name,
              categorySlug: slug,
              initialMembers: fallbackCount,
              initialSalary: ev.salaryAmount,
            );
          }
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loadingInit = false);
    }
  }

  TimeOfDay _parseTime(String hhmm) {
    final parts = hhmm.split(':');
    if (parts.length == 2) {
      return TimeOfDay(
        hour: int.tryParse(parts[0]) ?? 17,
        minute: int.tryParse(parts[1]) ?? 0,
      );
    }
    return const TimeOfDay(hour: 17, minute: 0);
  }

  String _formatTimeOfDay(TimeOfDay t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  String _formatTime12hClock(TimeOfDay t) {
    final h12 = t.hourOfPeriod == 0 ? 12 : t.hourOfPeriod;
    return '${h12.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  }

  String _periodLabel(TimeOfDay t) => t.period == DayPeriod.am ? 'AM' : 'PM';

  Future<TimeOfDay?> _pick12HourTime(TimeOfDay initialTime) {
    return showTimePicker(
      context: context,
      initialTime: initialTime,
      builder: (ctx, child) {
        return MediaQuery(
          data: MediaQuery.of(ctx).copyWith(alwaysUse24HourFormat: false),
          child: child ?? const SizedBox.shrink(),
        );
      },
    );
  }

  TimeOfDay _togglePeriod(TimeOfDay t) {
    final nextHour = t.period == DayPeriod.am ? (t.hour % 12) + 12 : (t.hour % 12);
    return TimeOfDay(hour: nextHour, minute: t.minute);
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _titleFocus.dispose();
    _venueCtrl.dispose();
    _addressCtrl.dispose();
    _addressFocus.dispose();
    _cityCtrl.dispose();
    _stateCtrl.dispose();
    _postalCtrl.dispose();
    _workersCtrl.dispose();
    _salaryCtrl.dispose();
    _instructionsCtrl.dispose();
    for (final entry in _roleAllocations.values) {
      entry.dispose();
    }
    super.dispose();
  }

  String _toSlug(String name) {
    final cleaned = name
        .trim()
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-|-$'), '');
    return cleaned.isNotEmpty ? cleaned : 'custom-${DateTime.now().millisecondsSinceEpoch}';
  }

  void _syncTotalWorkersFromRoles() {
    if (_roleAllocations.isEmpty) return;
    final total = _roleAllocations.values.fold<int>(
      0,
      (sum, entry) => sum + (entry.members > 0 ? entry.members : 0),
    );
    if (total > 0) {
      _workersCtrl.text = total.toString();
    }
  }

  void _toggleWorkerCategory(CategoryItem cat, bool selected) {
    final slug = cat.slug.isNotEmpty ? cat.slug : _toSlug(cat.name);
    setState(() {
      if (selected) {
        _selectedWorkerCategories.add(slug);
        _roleAllocations.putIfAbsent(
          slug,
          () => _RoleAllocationEntry(
            categoryName: cat.name,
            categorySlug: slug,
            initialMembers: 1,
            initialSalary: double.tryParse(_salaryCtrl.text.trim()) ?? 500,
          ),
        );
      } else {
        _selectedWorkerCategories.remove(slug);
        _roleAllocations.remove(slug)?.dispose();
      }
      _syncTotalWorkersFromRoles();
    });
  }

  Future<void> _showAddCustomCategoryDialog() async {
    final createdName = await showDialog<String>(
      context: context,
      builder: (_) => const _CustomCategoryDialog(),
    );
    if (createdName == null || createdName.isEmpty || !mounted) return;

    try {
      final created = await ref
          .read(sharedRepositoryProvider)
          .createCustomWorkerCategory(createdName);
      if (!mounted) return;
      setState(() {
        final exists = _workerCategories.any(
          (c) =>
              c.slug == created.slug ||
              c.name.toLowerCase() == created.name.toLowerCase(),
        );
        if (!exists) {
          _workerCategories = [..._workerCategories, created];
        }
      });
      _toggleWorkerCategory(created, true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
      );
    }
  }

  void _applyEventLocation(LocationResult loc) {
    setState(() {
      _capturedLat = loc.latitude;
      _capturedLng = loc.longitude;
      if (loc.fullAddress != null && loc.fullAddress!.isNotEmpty) {
        _addressCtrl.text = loc.fullAddress!;
      } else if (loc.bestLabel != null && loc.bestLabel!.isNotEmpty) {
        _addressCtrl.text = loc.bestLabel!;
      }
      if (loc.city != null && loc.city!.isNotEmpty) {
        _cityCtrl.text = loc.city!;
      }
      if (loc.state != null && loc.state!.isNotEmpty) {
        _stateCtrl.text = loc.state!;
      }
      if (loc.postalCode != null && loc.postalCode!.isNotEmpty) {
        _postalCtrl.text = loc.postalCode!;
      }
    });
  }

  Future<void> _fetchAddressFromVenue(String rawQuery) async {
    final trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Enter a venue or landmark name first',
              'முதலில் மண்டபம் அல்லது இடத்தின் பெயரை உள்ளிடவும்',
            ),
          ),
        ),
      );
      return;
    }

    setState(() => _searchingVenue = true);
    try {
      final dio = ref.read(dioProvider);
      var results = await LocationHelper.searchPlaces(trimmed, dio: dio);
      if (results.isEmpty &&
          _cityCtrl.text.trim().isNotEmpty &&
          !trimmed.toLowerCase().contains(_cityCtrl.text.trim().toLowerCase())) {
        results = await LocationHelper.searchPlaces(
          '$trimmed, ${_cityCtrl.text.trim()}',
          dio: dio,
        );
      }
      if (!mounted) return;
      if (results.isNotEmpty) {
        final chosen = results.first;
        _applyEventLocation(chosen);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              chosen.bestLabel != null
                  ? '${context.tr('Address fetched', 'முகவரி பெறப்பட்டது')}: ${chosen.bestLabel}'
                  : context.tr(
                      'Address fetched from venue location',
                      'இடத்தின் பெயரிலிருந்து முகவரி பெறப்பட்டது',
                    ),
            ),
            backgroundColor: AppColors.primaryGreen,
          ),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Exact hall not found in map index. Check Google Maps or enter address manually.',
                'வரைபடத்தில் துல்லியமான இடம் கிடைக்கவில்லை. Google Maps பார்க்கவும் அல்லது கையால் உள்ளிடவும்.',
              ),
            ),
            action: SnackBarAction(
              label: context.tr('Google Maps', 'Google Maps'),
              onPressed: () => ContactLauncher.openMapsDirections(
                context,
                addressQuery: _cityCtrl.text.trim().isNotEmpty
                    ? '$trimmed, ${_cityCtrl.text.trim()}'
                    : trimmed,
              ),
            ),
          ),
        );
        _addressFocus.requestFocus();
      }
    } finally {
      if (mounted) setState(() => _searchingVenue = false);
    }
  }

  void _enterAddressManually() {
    setState(() => _searchingVenue = false);
    _addressFocus.requestFocus();
  }

  Future<void> _captureGps() async {
    setState(() => _fetchingGps = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: ref.read(dioProvider));
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        _applyEventLocation(loc);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              loc.bestLabel != null
                  ? '${context.tr('Location fetched', 'இருப்பிடம் பெறப்பட்டது')}: ${loc.bestLabel}'
                  : context.tr('GPS location captured', 'GPS இருப்பிடம் பெறப்பட்டது'),
            ),
            backgroundColor: AppColors.primaryGreen,
          ),
        );
      } else {
        LocationHelper.showLocationError(
          context,
          res.status,
          onPickOnMap: _pickEventOnMap,
        );
      }
    } finally {
      if (mounted) setState(() => _fetchingGps = false);
    }
  }

  Future<void> _pickEventOnMap() async {
    final picked = await showMapLocationPickerSheet(
      context: context,
      dio: ref.read(dioProvider),
      initialLatitude: _capturedLat,
      initialLongitude: _capturedLng,
      title: context.tr('Pin Event Venue on Map', 'நிகழ்வு இடத்தை வரைபடத்தில் தேர்வு செய்க'),
    );
    if (!mounted || picked == null) return;
    _applyEventLocation(picked);
  }

  String? _resolveCategoryIdForText(String rawText) {
    if (_eventCategories.isEmpty) return _eventCategoryId;
    final lower = rawText.trim().toLowerCase();
    for (final cat in _eventCategories) {
      final en = cat.name.toLowerCase();
      final ta = context.l10n.category(cat.name).toLowerCase();
      if (lower == en || lower == ta) return cat.id;
    }
    for (final cat in _eventCategories) {
      final words = cat.name
          .toLowerCase()
          .split(RegExp(r'[^a-z0-9]+'))
          .where((w) => w.length > 2);
      if (words.any((w) => lower.contains(w))) {
        return cat.id;
      }
    }
    final fallback = _eventCategories.where(
      (c) => c.name.toLowerCase().contains('other'),
    );
    return fallback.isNotEmpty
        ? fallback.first.id
        : (_eventCategoryId ?? _eventCategories.first.id);
  }

  Map<String, dynamic> _buildPayload({required bool saveAsDraft}) {
    final titleText = _titleCtrl.text.trim();
    final resolvedCategoryId = _resolveCategoryIdForText(titleText);
    final autoDescription = _instructionsCtrl.text.trim().isNotEmpty
        ? _instructionsCtrl.text.trim()
        : '$titleText at ${_venueCtrl.text.trim()}, ${_cityCtrl.text.trim()}';
    final roleRequirements = _roleAllocations.values
        .map((r) => {
              'categoryName': r.categoryName,
              'categorySlug': r.categorySlug,
              'workersNeeded': r.members,
              'salaryAmount': r.salary,
            })
        .toList();
    final totalWorkers = roleRequirements.isNotEmpty
        ? _roleAllocations.values.fold<int>(0, (sum, r) => sum + r.members)
        : int.parse(_workersCtrl.text.trim());
    final effectiveSalary = roleRequirements.isNotEmpty
        ? _roleAllocations.values
            .map((r) => r.salary)
            .reduce((a, b) => a < b ? a : b)
        : double.parse(_salaryCtrl.text.trim());

    return {
      'title': titleText,
      'eventCategoryId': resolvedCategoryId,
      'description': autoDescription,
      'eventDate': _eventDate.toIso8601String().split('T').first,
      'startTime': _formatTimeOfDay(_startTime),
      'endTime': _formatTimeOfDay(_endTime),
      'venueName': _venueCtrl.text.trim(),
      'address': _addressCtrl.text.trim(),
      'city': _cityCtrl.text.trim(),
      'state': _stateCtrl.text.trim(),
      'postalCode': _postalCtrl.text.trim(),
      if (_capturedLat != null) 'latitude': _capturedLat,
      if (_capturedLng != null) 'longitude': _capturedLng,
      'workersRequired': totalWorkers,
      'workerCategoriesNeeded': _selectedWorkerCategories.toList(),
      if (roleRequirements.isNotEmpty) 'roleRequirements': roleRequirements,
      'minExperienceYears': 0,
      'salaryAmount': effectiveSalary,
      'salaryBasis': _salaryBasis,
      'foodAvailable': _foodAvailable,
      'uniformAvailable': _uniformAvailable,
      'accommodationAvailable': _accommodationAvailable,
      if (_instructionsCtrl.text.trim().isNotEmpty)
        'additionalInstructions': _instructionsCtrl.text.trim(),
      'applicationClosingDate': _closingDate.toIso8601String(),
      if (!_isEditing) 'saveAsDraft': saveAsDraft,
    };
  }

  Future<void> _submit({required bool saveAsDraft}) async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (_eventCategoryId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Please select an event category',
              'நிகழ்வு வகையைத் தேர்ந்தெடுக்கவும்',
            ),
          ),
        ),
      );
      return;
    }
    if (_selectedWorkerCategories.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Select at least one worker category needed',
              'குறைந்தது ஒரு பணியாளர் வகையைத் தேர்ந்தெடுக்கவும்',
            ),
          ),
        ),
      );
      return;
    }
    for (final role in _roleAllocations.values) {
      if (role.members <= 0 || role.salary <= 0) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Enter valid members and salary for ${role.categoryName}',
                '${role.categoryName} வகைக்கு சரியான எண்ணிக்கையும் ஊதியமும் உள்ளிடவும்',
              ),
            ),
          ),
        );
        return;
      }
    }

    setState(() => _saving = true);
    try {
      final payload = _buildPayload(saveAsDraft: saveAsDraft);
      if (_isEditing) {
        await ref.read(ownerRepositoryProvider).updateEvent(widget.eventId!, payload);
      } else {
        await ref.read(ownerRepositoryProvider).createEvent(payload);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _isEditing
                ? context.tr('Event updated successfully', 'நிகழ்வு புதுப்பிக்கப்பட்டது')
                : (saveAsDraft
                    ? context.tr('Saved to Drafts', 'வரைவில் சேமிக்கப்பட்டது')
                    : context.tr(
                        'Event published successfully!',
                        'நிகழ்வு வெற்றிகரமாக வெளியிடப்பட்டது!',
                      )),
          ),
          backgroundColor: AppColors.success,
        ),
      );
      context.pop();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showPreviewSheet() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            14,
            20,
            MediaQuery.viewInsetsOf(ctx).bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.border,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  context.tr('Event Preview', 'நிகழ்வு முன்னோட்டம்'),
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
              const Divider(height: 20),
              Text(_titleCtrl.text.trim(),
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text(
                '${DateFormatter.formatDate(_eventDate)} • ${DateFormatter.formatHourMinute12h(_startTime.hour, _startTime.minute)} - ${DateFormatter.formatHourMinute12h(_endTime.hour, _endTime.minute)}',
                style: const TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(height: 6),
              Text('${_venueCtrl.text.trim()}, ${_cityCtrl.text.trim()}, ${_stateCtrl.text.trim()}'),
              const SizedBox(height: 10),
              Text(
                '${context.tr('Total Workers', 'மொத்த பணியாளர்கள்')}: ${_workersCtrl.text.trim()} • ${context.l10n.salaryBasis(_salaryBasis)}',
                style: const TextStyle(
                    fontWeight: FontWeight.w700, color: AppColors.primaryGreen),
              ),
              if (_roleAllocations.isNotEmpty) ...[
                const SizedBox(height: 8),
                ..._roleAllocations.values.map(
                  (r) => Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Text(
                      '• ${context.l10n.category(r.categoryName)}: ${r.members} ${context.tr('members', 'நபர்கள்')} • ₹${r.salary.toStringAsFixed(0)} ${context.l10n.salaryBasis(_salaryBasis)}',
                      style: const TextStyle(fontSize: 13, color: AppColors.textDark),
                    ),
                  ),
                ),
              ],
              if (_instructionsCtrl.text.trim().isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(_instructionsCtrl.text.trim()),
              ],
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: [
                  if (_foodAvailable)
                    Chip(label: Text(context.tr('Food Provided', 'உணவு உண்டு'))),
                  if (_uniformAvailable)
                    Chip(label: Text(context.tr('Uniform Provided', 'சீருடை உண்டு'))),
                  if (_accommodationAvailable)
                    Chip(label: Text(context.tr('Accommodation', 'தங்குமிடம்'))),
                ],
              ),
              const SizedBox(height: 18),
              PrimaryButton(
                label: _isEditing
                    ? context.tr('Save Changes', 'மாற்றங்களைச் சேமி')
                    : context.tr('Confirm & Publish Event', 'உறுதிசெய்து வெளியிடு'),
                onPressed: () {
                  Navigator.pop(ctx);
                  _submit(saveAsDraft: false);
                },
              ),
            ],
          ),
        ),
      ),
      ),
    );
  }

  Widget _buildEventCategoryComboField(BuildContext context) {
    final query = _titleCtrl.text.trim().toLowerCase();
    final isExactPreset = _eventCategories.any((c) =>
        c.name.toLowerCase() == query ||
        context.l10n.category(c.name).toLowerCase() == query);

    final matchingCategories = (query.isEmpty || isExactPreset)
        ? _eventCategories
        : _eventCategories.where((c) {
            final en = c.name.toLowerCase();
            final ta = context.l10n.category(c.name).toLowerCase();
            return en.contains(query) || ta.contains(query);
          }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextFormField(
          controller: _titleCtrl,
          focusNode: _titleFocus,
          textInputAction: TextInputAction.next,
          onTap: () {
            if (!_categoryDropdownOpen) {
              setState(() => _categoryDropdownOpen = true);
            }
          },
          onChanged: (value) {
            setState(() {
              _categoryDropdownOpen = true;
              _eventCategoryId = _resolveCategoryIdForText(value);
            });
          },
          validator: (v) => AppValidators.requiredTr(
            context,
            v,
            'Event category or name',
            'நிகழ்வு வகை அல்லது பெயர்',
          ),
          decoration: InputDecoration(
            labelText: context.tr(
              '1. Event Category / Name *',
              '1. நிகழ்வு வகை / பெயர் *',
            ),
            hintText: context.tr(
              'Select or type your event (e.g. Wedding, Birthday)',
              'நிகழ்வை உள்ளிடவும் அல்லது கீழே தேர்வு செய்யவும்',
            ),
            prefixIcon: const Icon(Icons.celebration_outlined, size: 20),
            suffixIcon: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_titleCtrl.text.isNotEmpty)
                  IconButton(
                    tooltip: context.tr('Clear', 'அழி'),
                    icon: const Icon(Icons.close_rounded, size: 18),
                    onPressed: () {
                      setState(() {
                        _titleCtrl.clear();
                        _categoryDropdownOpen = true;
                      });
                    },
                  ),
                IconButton(
                  tooltip: context.tr('Show categories', 'வகைகளைக் காட்டு'),
                  icon: Icon(
                    _categoryDropdownOpen
                        ? Icons.keyboard_arrow_up_rounded
                        : Icons.keyboard_arrow_down_rounded,
                  ),
                  onPressed: () {
                    setState(() => _categoryDropdownOpen = !_categoryDropdownOpen);
                  },
                ),
              ],
            ),
          ),
        ),
        if (_categoryDropdownOpen)
          Container(
            margin: const EdgeInsets.only(top: 6),
            constraints: const BoxConstraints(maxHeight: 220),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.primaryGreen.withValues(alpha: 0.4)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.06),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: Material(
              color: AppColors.white,
              borderRadius: BorderRadius.circular(13),
              clipBehavior: Clip.antiAlias,
              child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.symmetric(vertical: 4),
              children: [
                if (query.isNotEmpty && !isExactPreset)
                  ListTile(
                    dense: true,
                    leading: const Icon(
                      Icons.edit_note_rounded,
                      size: 20,
                      color: AppColors.primaryGreen,
                    ),
                    title: Text(
                      context.tr(
                        'Use custom: "${_titleCtrl.text.trim()}"',
                        'இதைப் பயன்படுத்து: "${_titleCtrl.text.trim()}"',
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.primaryGreenDark,
                      ),
                    ),
                    onTap: () {
                      setState(() {
                        _eventCategoryId = _resolveCategoryIdForText(_titleCtrl.text);
                        _categoryDropdownOpen = false;
                      });
                      _titleFocus.unfocus();
                    },
                  ),
                if (query.isNotEmpty && !isExactPreset && matchingCategories.isNotEmpty)
                  const Divider(height: 1),
                ...matchingCategories.map((cat) {
                  final localizedName = context.l10n.category(cat.name);
                  final isSelected = _eventCategoryId == cat.id &&
                      (_titleCtrl.text.trim().toLowerCase() == cat.name.toLowerCase() ||
                          _titleCtrl.text.trim().toLowerCase() ==
                              localizedName.toLowerCase());
                  return ListTile(
                    dense: true,
                    selected: isSelected,
                    selectedTileColor: AppColors.primaryGreenLight.withValues(alpha: 0.6),
                    leading: Icon(
                      isSelected ? Icons.check_circle_rounded : Icons.category_outlined,
                      size: 18,
                      color: isSelected ? AppColors.primaryGreen : AppColors.textMuted,
                    ),
                    title: Text(
                      localizedName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                        color: AppColors.textDark,
                      ),
                    ),
                    onTap: () {
                      setState(() {
                        _titleCtrl.text = localizedName;
                        _titleCtrl.selection = TextSelection.collapsed(
                          offset: localizedName.length,
                        );
                        _eventCategoryId = cat.id;
                        _categoryDropdownOpen = false;
                      });
                      _titleFocus.unfocus();
                    },
                  );
                }),
              ],
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingInit) {
      return Scaffold(
        appBar: AppBar(
          title: Text(
            _isEditing
                ? context.tr('Edit Event', 'நிகழ்வைத் திருத்து')
                : context.tr('Create Event', 'நிகழ்வை உருவாக்கு'),
          ),
        ),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _isEditing
              ? context.tr('Edit Event', 'நிகழ்வைத் திருத்து')
              : context.tr('Create Catering Event', 'கேட்டரிங் நிகழ்வு உருவாக்கு'),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Top Visual Header Card
                Container(
                  constraints: const BoxConstraints(minHeight: 120),
                  decoration: BoxDecoration(
                    color: AppColors.emeraldFeature,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    children: [
                      Positioned.fill(
                        child: Image.asset(
                          AppImages.heroWeddingBanquet,
                          fit: BoxFit.cover,
                          alignment: Alignment.centerRight,
                        ),
                      ),
                      Positioned.fill(
                        child: Container(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.centerLeft,
                              end: Alignment.centerRight,
                              stops: const [0.0, 0.65, 1.0],
                              colors: [
                                AppColors.emeraldFeature,
                                AppColors.emeraldFeature.withValues(alpha: 0.90),
                                Colors.transparent,
                              ],
                            ),
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.all(16),
                        child: Row(
                          children: [
                            Expanded(
                              flex: 75,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    _isEditing
                                        ? context.tr(
                                            'Update Event Staffing',
                                            'நிகழ்வு பணியாளர் விவரங்களைப் புதுப்பி',
                                          )
                                        : context.tr(
                                            'Host Your Catering Event',
                                            'உங்கள் கேட்டரிங் நிகழ்வை நடத்துங்கள்',
                                          ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: AppColors.white,
                                      fontSize: 18,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    context.tr(
                                      'Fill shift timing, venue, pay & perks to attract verified staff.',
                                      'சிறந்த பணியாளர்களைப் பெற நேரம், இடம், ஊதியம் & சலுகைகளை உள்ளிடவும்.',
                                    ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: AppColors.white.withValues(alpha: 0.86),
                                      fontSize: 12.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const Spacer(flex: 25),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Event Details', 'நிகழ்வு விவரங்கள்'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        _buildEventCategoryComboField(context),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Schedule & Venue', 'நேரம் & மண்டப முகவரி'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: InkWell(
                                onTap: () async {
                                  final picked = await showDatePicker(
                                    context: context,
                                    initialDate: _eventDate,
                                    firstDate: DateTime.now(),
                                    lastDate: DateTime.now().add(const Duration(days: 365)),
                                  );
                                  if (picked != null) setState(() => _eventDate = picked);
                                },
                                child: InputDecorator(
                                  decoration: InputDecoration(
                                    labelText: context.tr('2. Event Date *', '2. நிகழ்வு தேதி *'),
                                  ),
                                  child: Text(
                                    DateFormatter.formatDate(_eventDate),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: InkWell(
                                onTap: () async {
                                  final picked = await showDatePicker(
                                    context: context,
                                    initialDate: _closingDate,
                                    firstDate: DateTime.now(),
                                    lastDate: _eventDate,
                                  );
                                  if (picked != null) {
                                    setState(() => _closingDate = DateTime(
                                        picked.year, picked.month, picked.day, 23, 59));
                                  }
                                },
                                child: InputDecorator(
                                  decoration: InputDecoration(
                                    labelText: context.tr('Closing Date *', 'கடைசி தேதி *'),
                                  ),
                                  child: Text(
                                    DateFormatter.formatDate(_closingDate),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: _TimePickerBox(
                                label: context.tr('3. Start Time *', '3. தொடங்கும் நேரம் *'),
                                time12h: _formatTime12hClock(_startTime),
                                period: _periodLabel(_startTime),
                                onTap: () async {
                                  final t = await _pick12HourTime(_startTime);
                                  if (t != null) setState(() => _startTime = t);
                                },
                                onTogglePeriod: () =>
                                    setState(() => _startTime = _togglePeriod(_startTime)),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _TimePickerBox(
                                label: context.tr('4. End Time *', '4. முடியும் நேரம் *'),
                                time12h: _formatTime12hClock(_endTime),
                                period: _periodLabel(_endTime),
                                onTap: () async {
                                  final t = await _pick12HourTime(_endTime);
                                  if (t != null) setState(() => _endTime = t);
                                },
                                onTogglePeriod: () =>
                                    setState(() => _endTime = _togglePeriod(_endTime)),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _venueCtrl,
                          label: context.tr('5. Venue Name *', '5. மண்டபம் / இடத்தின் பெயர் *'),
                          hint: context.tr(
                            'e.g. MRC Mahal Madurai',
                            'எ.கா. MRC மஹால் மதுரை',
                          ),
                          suffixIcon: _searchingVenue
                              ? const Padding(
                                  padding: EdgeInsets.all(12),
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(strokeWidth: 2),
                                  ),
                                )
                              : IconButton(
                                  tooltip: context.tr(
                                    'Fetch Address from Map',
                                    'வரைபடத்திலிருந்து முகவரி பெறு',
                                  ),
                                  icon: const Icon(
                                    Icons.travel_explore_rounded,
                                    color: AppColors.primaryGreen,
                                  ),
                                  onPressed: () => _fetchAddressFromVenue(_venueCtrl.text),
                                ),
                          validator: (v) =>
                              AppValidators.requiredTr(context, v, 'Venue name', 'இடத்தின் பெயர்'),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _searchingVenue
                                    ? null
                                    : () => _fetchAddressFromVenue(_venueCtrl.text),
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 40),
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                ),
                                icon: const Icon(Icons.place_outlined, size: 17),
                                label: Text(
                                  context.tr('Fetch Address', 'முகவரி பெறு'),
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12.5),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _enterAddressManually,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 40),
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                ),
                                icon: const Icon(Icons.edit_note_rounded, size: 18),
                                label: Text(
                                  context.tr('Fill Manually', 'கையால் உள்ளிடு'),
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12.5),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _addressCtrl,
                          focusNode: _addressFocus,
                          label: context.tr('6. Complete Address *', '6. முழு முகவரி *'),
                          maxLines: 2,
                          validator: (v) =>
                              AppValidators.requiredTr(context, v, 'Address', 'முகவரி'),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: AppTextField(
                                controller: _cityCtrl,
                                label: context.tr('7. City *', '7. நகரம் *'),
                                validator: (v) =>
                                    AppValidators.requiredTr(context, v, 'City', 'நகரம்'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: AppTextField(
                                controller: _stateCtrl,
                                label: context.tr('8. State *', '8. மாநிலம் *'),
                                validator: (v) =>
                                    AppValidators.requiredTr(context, v, 'State', 'மாநிலம்'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _postalCtrl,
                          label: context.tr('9. Postal Code *', '9. அஞ்சல் குறியீடு *'),
                          validator: (v) => AppValidators.requiredTr(
                            context,
                            v,
                            'Postal code',
                            'அஞ்சல் குறியீடு',
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _fetchingGps ? null : _captureGps,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 46),
                                  backgroundColor:
                                      _capturedLat != null ? AppColors.primaryGreenLight : null,
                                ),
                                icon: _fetchingGps
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(strokeWidth: 2),
                                      )
                                    : Icon(
                                        _capturedLat != null
                                            ? Icons.check_circle_rounded
                                            : Icons.my_location_rounded,
                                        size: 18,
                                      ),
                                label: Text(
                                  _capturedLat != null
                                      ? context.tr('GPS Fetched ✓', 'GPS பெறப்பட்டது ✓')
                                      : context.tr('Fetch GPS', 'GPS பெறு'),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _pickEventOnMap,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 46),
                                ),
                                icon: const Icon(Icons.map_rounded, size: 18),
                                label: Text(
                                  context.tr('Pick on Map', 'வரைபடத்தில் தேர்வு'),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Staffing & Compensation', 'பணியாளர்கள் & ஊதியம்'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _workersCtrl,
                          label: context.tr('10. Workers Needed *', '10. தேவையான பணியாளர்கள் *'),
                          keyboardType: TextInputType.number,
                          validator: (v) => AppValidators.positiveTr(
                            context,
                            v,
                            'Workers needed',
                            'பணியாளர் எண்ணிக்கை',
                          ),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                context.tr(
                                  '11. Worker Categories Needed *',
                                  '11. தேவையான பணியாளர் வகைகள் *',
                                ),
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                              ),
                            ),
                            TextButton.icon(
                              onPressed: _showAddCustomCategoryDialog,
                              style: TextButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              icon: const Icon(Icons.add_circle_outline_rounded, size: 18),
                              label: Text(
                                context.tr('Add Work Category', 'புதிய வகை சேர்'),
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: _workerCategories.map((cat) {
                            final slug = cat.slug.isNotEmpty ? cat.slug : _toSlug(cat.name);
                            final selected = _selectedWorkerCategories.contains(slug) ||
                                _selectedWorkerCategories.contains(cat.name);
                            return FilterChip(
                              label: Text(context.l10n.category(cat.name)),
                              selected: selected,
                              onSelected: (val) => _toggleWorkerCategory(cat, val),
                            );
                          }).toList(),
                        ),
                        if (_roleAllocations.isNotEmpty) ...[
                          const SizedBox(height: 14),
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.primaryGreenLight.withValues(alpha: 0.42),
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: AppColors.primaryGreen.withValues(alpha: 0.22),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  context.tr(
                                    'Members & Salary per Service',
                                    'ஒவ்வொரு பணிக்கும் ஆட்கள் & ஊதியம்',
                                  ),
                                  style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.primaryGreenDark,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                ..._roleAllocations.values.map((entry) {
                                  return Container(
                                    margin: const EdgeInsets.only(bottom: 10),
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: AppColors.white,
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(color: AppColors.border),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                context.l10n.category(entry.categoryName),
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w700,
                                                  fontSize: 13.5,
                                                ),
                                              ),
                                            ),
                                            IconButton(
                                              onPressed: () => _toggleWorkerCategory(
                                                CategoryItem(
                                                  id: entry.categorySlug,
                                                  name: entry.categoryName,
                                                  slug: entry.categorySlug,
                                                ),
                                                false,
                                              ),
                                              icon: const Icon(Icons.close_rounded, size: 18),
                                              padding: EdgeInsets.zero,
                                              constraints: const BoxConstraints(),
                                              tooltip: context.tr('Remove', 'நீக்கு'),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 10),
                                        Row(
                                          children: [
                                            Expanded(
                                              child: TextFormField(
                                                controller: entry.membersCtrl,
                                                keyboardType: TextInputType.number,
                                                onChanged: (_) => setState(_syncTotalWorkersFromRoles),
                                                decoration: InputDecoration(
                                                  labelText: context.tr('Members *', 'நபர்கள் *'),
                                                  isDense: true,
                                                  prefixIcon: const Icon(
                                                    Icons.groups_outlined,
                                                    size: 18,
                                                  ),
                                                ),
                                              ),
                                            ),
                                            const SizedBox(width: 10),
                                            Expanded(
                                              child: TextFormField(
                                                controller: entry.salaryCtrl,
                                                keyboardType: TextInputType.number,
                                                decoration: InputDecoration(
                                                  labelText: context.tr('Salary (₹) *', 'ஊதியம் (₹) *'),
                                                  isDense: true,
                                                  prefixIcon: const Icon(
                                                    Icons.currency_rupee_rounded,
                                                    size: 17,
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  );
                                }),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: AppTextField(
                                controller: _salaryCtrl,
                                label: context.tr('12. Base Salary (₹) *', '12. அடிப்படை ஊதியம் (₹) *'),
                                keyboardType: TextInputType.number,
                                validator: (v) => AppValidators.positiveTr(
                                  context,
                                  v,
                                  'Salary',
                                  'ஊதியம்',
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                initialValue: _salaryBasis,
                                isExpanded: true,
                                decoration: InputDecoration(
                                  labelText: context.tr('13. Pay Basis *', '13. ஊதிய முறை *'),
                                ),
                                items: [
                                  DropdownMenuItem(
                                    value: 'PER_DAY',
                                    child: Text(
                                      context.tr('Per Day', 'நாளுக்கு'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'PER_SHIFT',
                                    child: Text(
                                      context.tr('Per Shift', 'ஷிப்டிற்கு'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'PER_HOUR',
                                    child: Text(
                                      context.tr('Per Hour', 'மணிநேரத்திற்கு'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                                onChanged: (v) => setState(() => _salaryBasis = v ?? 'PER_DAY'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Perks & Instructions', 'சலுகைகள் & வழிமுறைகள்'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 6),
                        SwitchListTile(
                          value: _foodAvailable,
                          onChanged: (v) => setState(() => _foodAvailable = v),
                          title: Text(context.tr('14. Food Provided', '14. உணவு வழங்கப்படும்')),
                          activeThumbColor: AppColors.primaryGreen,
                          contentPadding: EdgeInsets.zero,
                        ),
                        SwitchListTile(
                          value: _uniformAvailable,
                          onChanged: (v) => setState(() => _uniformAvailable = v),
                          title: Text(context.tr('15. Uniform Provided', '15. சீருடை வழங்கப்படும்')),
                          activeThumbColor: AppColors.primaryGreen,
                          contentPadding: EdgeInsets.zero,
                        ),
                        SwitchListTile(
                          value: _accommodationAvailable,
                          onChanged: (v) => setState(() => _accommodationAvailable = v),
                          title: Text(
                            context.tr('16. Accommodation Provided', '16. தங்குமிடம் வழங்கப்படும்'),
                          ),
                          activeThumbColor: AppColors.primaryGreen,
                          contentPadding: EdgeInsets.zero,
                        ),
                        const SizedBox(height: 10),
                        AppTextField(
                          controller: _instructionsCtrl,
                          label: context.tr('17. Additional Instructions', '17. கூடுதல் வழிமுறைகள்'),
                          maxLines: 3,
                          hint: context.tr(
                            'Dress code, reporting gate, shift notes...',
                            'ஆடை முறை, நுழைவு வாயில், பணி குறிப்புகள்...',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                PrimaryButton(
                  label: context.tr('Preview Event', 'நிகழ்வை முன்னோட்டமிடு'),
                  outlined: true,
                  icon: Icons.visibility_outlined,
                  onPressed: _saving ? null : _showPreviewSheet,
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    if (!_isEditing) ...[
                      Expanded(
                        child: PrimaryButton(
                          label: context.tr('Save Draft', 'வரைவாக சேமி'),
                          outlined: true,
                          isLoading: _saving,
                          onPressed: () => _submit(saveAsDraft: true),
                        ),
                      ),
                      const SizedBox(width: 12),
                    ],
                    Expanded(
                      child: PrimaryButton(
                        label: _isEditing
                            ? context.tr('Save Changes', 'மாற்றங்களைச் சேமி')
                            : context.tr('Publish Event', 'நிகழ்வை வெளியிடு'),
                        isLoading: _saving,
                        onPressed: () => _submit(saveAsDraft: false),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TimePickerBox extends StatelessWidget {
  final String label;
  final String time12h;
  final String period;
  final VoidCallback onTap;
  final VoidCallback onTogglePeriod;

  const _TimePickerBox({
    required this.label,
    required this.time12h,
    required this.period,
    required this.onTap,
    required this.onTogglePeriod,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Flexible(
              child: Text(
                time12h,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textDark,
                ),
              ),
            ),
            const SizedBox(width: 6),
            GestureDetector(
              onTap: onTogglePeriod,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: AppColors.primaryGreenLight,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: AppColors.primaryGreen.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  period,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primaryGreenDark,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CustomCategoryDialog extends StatefulWidget {
  const _CustomCategoryDialog();

  @override
  State<_CustomCategoryDialog> createState() => _CustomCategoryDialogState();
}

class _CustomCategoryDialogState extends State<_CustomCategoryDialog> {
  final _ctrl = TextEditingController();

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(
        context.tr('Add Custom Work Category', 'புதிய பணி வகையைச் சேர்க்கவும்'),
      ),
      content: TextField(
        controller: _ctrl,
        textCapitalization: TextCapitalization.words,
        decoration: InputDecoration(
          labelText: context.tr('Category Name *', 'பணி வகையின் பெயர் *'),
          hintText: context.tr(
            'e.g. Banana Leaf Server',
            'எ.கா. வாழை இலை பரிமாறுபவர்',
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(context.tr('Cancel', 'ரத்து')),
        ),
        ElevatedButton(
          onPressed: () {
            final text = _ctrl.text.trim();
            if (text.isEmpty) return;
            Navigator.pop(context, text);
          },
          child: Text(context.tr('Add', 'சேர்')),
        ),
      ],
    );
  }
}

