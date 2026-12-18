import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/widgets/promo_cards.dart';
import '../../../core/widgets/state_views.dart';
import '../../../data/models/event_models.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/shared_repository.dart';
import '../../../data/repositories/worker_repository.dart';

class WorkerDiscoverScreen extends ConsumerStatefulWidget {
  const WorkerDiscoverScreen({super.key});

  @override
  ConsumerState<WorkerDiscoverScreen> createState() => _WorkerDiscoverScreenState();
}

class _WorkerDiscoverScreenState extends ConsumerState<WorkerDiscoverScreen> {
  final _searchCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _minSalaryCtrl = TextEditingController();
  final _maxSalaryCtrl = TextEditingController();

  String _sortBy = 'latest';
  String? _selectedEventCategoryId;
  String? _selectedWorkerCategory;
  int? _maxExperience;
  bool _nearbyOnly = false;
  double? _lat;
  double? _lng;

  List<CategoryItem> _eventCategories = [];
  List<CategoryItem> _workerCategories = [];
  List<EventModel> _events = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadCategories();
    _fetchEvents();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _cityCtrl.dispose();
    _minSalaryCtrl.dispose();
    _maxSalaryCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final cats = await ref.read(sharedRepositoryProvider).getCategories();
      if (mounted) {
        setState(() {
          _eventCategories = cats.eventCategories;
          _workerCategories = cats.workerCategories;
        });
      }
    } catch (_) {}
  }

  Future<void> _fetchEvents() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(workerRepositoryProvider).discoverEvents({
        'q': _searchCtrl.text.trim(),
        'city': _cityCtrl.text.trim(),
        'eventCategoryId': _selectedEventCategoryId,
        'workerCategory': _selectedWorkerCategory,
        'minSalary': _minSalaryCtrl.text.trim(),
        'maxSalary': _maxSalaryCtrl.text.trim(),
        'maxExperience': _maxExperience,
        'sortBy': _sortBy,
        if (_nearbyOnly && _lat != null && _lng != null) ...{
          'lat': _lat,
          'lng': _lng,
          'radiusKm': 50,
        },
      });
      if (mounted) setState(() => _events = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleNearby() async {
    if (!_nearbyOnly) {
      final res = await LocationHelper.fetchCurrentLocation(
        dio: ref.read(dioProvider),
      );
      if (!mounted) return;
      if (!res.isSuccess) {
        LocationHelper.showLocationError(
          context,
          res.status,
          customFallback: context.tr(
            'Location permission denied. Filter by City instead.',
            'இருப்பிட அனுமதி மறுக்கப்பட்டது. நகரம் மூலம் வடிகட்டவும்.',
          ),
        );
        return;
      }
      final coords = res.location!;
      setState(() {
        _nearbyOnly = true;
        _lat = coords.latitude;
        _lng = coords.longitude;
        _sortBy = 'nearest';
      });
    } else {
      setState(() {
        _nearbyOnly = false;
        if (_sortBy == 'nearest') _sortBy = 'latest';
      });
    }
    _fetchEvents();
  }

  void _openFilterSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              20,
              14,
              20,
              MediaQuery.of(ctx).viewInsets.bottom + 20,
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
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        context.tr('Filter Jobs', 'பணிகளை வடிகட்டு'),
                        style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                      ),
                      TextButton(
                        onPressed: () {
                          _cityCtrl.clear();
                          _minSalaryCtrl.clear();
                          _maxSalaryCtrl.clear();
                          setState(() {
                            _selectedEventCategoryId = null;
                            _selectedWorkerCategory = null;
                            _maxExperience = null;
                            _nearbyOnly = false;
                          });
                          Navigator.pop(ctx);
                          _fetchEvents();
                        },
                        child: Text(context.tr('Clear All', 'அனைத்தையும் அழி')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _cityCtrl,
                    decoration: InputDecoration(
                      labelText: context.tr('City', 'நகரம்'),
                      hintText: context.tr('e.g. Bengaluru', 'உ.ம். சென்னை / பெங்களூரு'),
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String?>(
                    initialValue: _selectedEventCategoryId,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: context.tr('Event Type', 'நிகழ்வு வகை'),
                    ),
                    items: [
                      DropdownMenuItem(
                        value: null,
                        child: Text(
                          context.tr('All Event Types', 'அனைத்து நிகழ்வு வகைகளும்'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      ..._eventCategories.map(
                        (c) => DropdownMenuItem(
                          value: c.id,
                          child: Text(
                            context.l10n.category(c.name),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                    ],
                    onChanged: (v) => setModalState(() => _selectedEventCategoryId = v),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String?>(
                    initialValue: _selectedWorkerCategory,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: context.tr('Work Category', 'பணி வகை'),
                    ),
                    items: [
                      DropdownMenuItem(
                        value: null,
                        child: Text(
                          context.tr('All Work Roles', 'அனைத்துப் பணி வகைகளும்'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      ..._workerCategories.map(
                        (c) => DropdownMenuItem(
                          value: c.name,
                          child: Text(
                            context.l10n.category(c.name),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                    ],
                    onChanged: (v) => setModalState(() => _selectedWorkerCategory = v),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _minSalaryCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: context.tr('Min Pay (₹)', 'குறைந்த ஊதியம் (₹)'),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _maxSalaryCtrl,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: context.tr('Max Pay (₹)', 'அதிக ஊதியம் (₹)'),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<int?>(
                    initialValue: _maxExperience,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: context.tr('Experience Level', 'அனுபவ நிலை'),
                    ),
                    items: [
                      DropdownMenuItem(
                        value: null,
                        child: Text(
                          context.tr('Any Experience', 'எந்த அனுபவமும்'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      DropdownMenuItem(
                        value: 0,
                        child: Text(
                          context.tr('Fresher Friendly (0 yrs)', 'புதியவர்கள் (0 ஆண்டு)'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      DropdownMenuItem(
                        value: 1,
                        child: Text(
                          context.tr('Up to 1 year required', '1 ஆண்டு வரை தேவை'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      DropdownMenuItem(
                        value: 3,
                        child: Text(
                          context.tr('Up to 3 years required', '3 ஆண்டுகள் வரை தேவை'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                    onChanged: (v) => setModalState(() => _maxExperience = v),
                  ),
                  const SizedBox(height: 20),
                  ElevatedButton(
                    onPressed: () {
                      setState(() {});
                      Navigator.pop(ctx);
                      _fetchEvents();
                    },
                    child: Text(context.tr('Apply Filters', 'வடிகட்டிகளைப் பயன்படுத்து')),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Discover Catering Jobs', 'கேட்டரிங் பணிகளைத் தேடு')),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Container(
              color: AppColors.white,
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
              child: Column(
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _searchCtrl,
                          onChanged: (_) => setState(() {}),
                          onSubmitted: (_) => _fetchEvents(),
                          decoration: InputDecoration(
                            hintText: context.tr(
                              'Search weddings, venues, city...',
                              'திருமணம், மண்டபம், நகரம் தேடு...',
                            ),
                            prefixIcon: const Icon(Icons.search_rounded),
                            fillColor: AppColors.background,
                            suffixIcon: _searchCtrl.text.isNotEmpty
                                ? IconButton(
                                    icon: const Icon(Icons.close_rounded),
                                    onPressed: () {
                                      _searchCtrl.clear();
                                      setState(() {});
                                      _fetchEvents();
                                    },
                                  )
                                : null,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      SizedBox(
                        width: 52,
                        height: 52,
                        child: IconButton.filledTonal(
                          onPressed: _openFilterSheet,
                          style: IconButton.styleFrom(
                            backgroundColor: AppColors.primaryGreenLight,
                            foregroundColor: AppColors.primaryGreen,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                          icon: const Icon(Icons.tune_rounded),
                          tooltip: context.tr('Filters', 'வடிகட்டிகள்'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        FilterChip(
                          label: Text(context.tr('Nearby (50km)', 'அருகில் (50 கி.மீ.)')),
                          selected: _nearbyOnly,
                          onSelected: (_) => _toggleNearby(),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: Text(context.tr('Latest', 'புதியவை')),
                          selected: _sortBy == 'latest',
                          onSelected: (_) {
                            setState(() => _sortBy = 'latest');
                            _fetchEvents();
                          },
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: Text(context.tr('Highest Pay', 'அதிக ஊதியம்')),
                          selected: _sortBy == 'salary_high',
                          onSelected: (_) {
                            setState(() => _sortBy = 'salary_high');
                            _fetchEvents();
                          },
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: Text(context.tr('Closing Soon', 'விரைவில் முடியும்')),
                          selected: _sortBy == 'closing_soon',
                          onSelected: (_) {
                            setState(() => _sortBy = 'closing_soon');
                            _fetchEvents();
                          },
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: _fetchEvents,
                child: _loading
                    ? const SkeletonListView()
                    : _error != null
                        ? RefreshableStateContainer(
                            child: ErrorStateView(message: _error!, onRetry: _fetchEvents),
                          )
                        : _events.isEmpty
                            ? RefreshableStateContainer(
                                child: EmptyStateView(
                                  icon: Icons.search_off_rounded,
                                  title: context.tr(
                                    'No Matching Jobs Found',
                                    'பொருத்தமான பணிகள் எதுவும் இல்லை',
                                  ),
                                  subtitle: context.tr(
                                    'Try clearing some filters or searching another city.',
                                    'சில வடிகட்டிகளை நீக்கி அல்லது வேறு நகரத்தைத் தேடிப் பார்க்கவும்.',
                                  ),
                                  actionLabel: context.tr('Reset Search', 'மீட்டமை'),
                                  onAction: () {
                                    _searchCtrl.clear();
                                    _cityCtrl.clear();
                                    setState(() {
                                      _selectedEventCategoryId = null;
                                      _selectedWorkerCategory = null;
                                      _nearbyOnly = false;
                                    });
                                    _fetchEvents();
                                  },
                                ),
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _events.length,
                                separatorBuilder: (_, __) => const SizedBox(height: 14),
                                itemBuilder: (_, i) {
                                  final ev = _events[i];
                                  return EventPhotoCard(
                                    title: ev.title,
                                    subtitle: ev.ownerBusinessName ??
                                        context.tr('Catering Company', 'கேட்டரிங் நிறுவனம்'),
                                    categoryLabel: ev.eventCategoryName ?? ev.city,
                                    statusBadge: ev.myApplicationStatus,
                                    slotsLabel: ev.myApplicationStatus == null
                                        ? context.tr(
                                            '${ev.remainingVacancies} slots',
                                            '${ev.remainingVacancies} இடங்கள்',
                                          )
                                        : null,
                                    dateLabel:
                                        '${DateFormatter.formatDate(ev.eventDate)} (${DateFormatter.computeDurationLabel(ev.startTime, ev.endTime)})',
                                    locationLabel: '${ev.venueName}, ${ev.city}',
                                    salaryAmount: ev.salaryAmount,
                                    salaryBasis: ev.salaryBasis,
                                    salaryLabelOverride: ev.salarySummary(
                                      context.l10n.salaryBasis(ev.salaryBasis),
                                    ),
                                    roleTags: ev.roleRequirements
                                        .map(
                                          (r) =>
                                              '${context.l10n.category(r.categoryName)}: ${r.workersNeeded} • ₹${r.salaryAmount.toStringAsFixed(0)}',
                                        )
                                        .toList(),
                                    distanceKm: ev.distanceKm,
                                    foodAvailable: ev.foodAvailable,
                                    uniformAvailable: ev.uniformAvailable,
                                    onTap: () async {
                                      await context.push('/worker/events/${ev.id}');
                                      _fetchEvents();
                                    },
                                    footer: ev.distanceKm != null
                                        ? Text(
                                            context.tr(
                                              '${ev.distanceKm} km away',
                                              '${ev.distanceKm} கி.மீ. தொலைவில்',
                                            ),
                                            style: const TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w700,
                                              color: AppColors.info,
                                            ),
                                          )
                                        : null,
                                  );
                                },
                              ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
