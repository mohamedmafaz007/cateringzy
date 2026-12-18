import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/contact_launcher.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/json_parser.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/state_views.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/owner_repository.dart';

class EventApplicationsScreen extends ConsumerStatefulWidget {
  final String eventId;
  const EventApplicationsScreen({super.key, required this.eventId});

  @override
  ConsumerState<EventApplicationsScreen> createState() => _EventApplicationsScreenState();
}

class _EventApplicationsScreenState extends ConsumerState<EventApplicationsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  static const _tabKeys = [
    'PENDING',
    'ACCEPTED',
    'REJECTED',
    'WITHDRAWN',
    'COMPLETED',
  ];

  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _eventSummary;
  List<EventApplicationModel> _apps = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _tabKeys.length, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) _load();
    });
    _load();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  String _tabLabel(BuildContext context, String key) {
    final counts = _eventSummary?['statusCounts'];
    int? count;
    if (counts is Map) {
      count = JsonParser.toIntOrNull(counts[key.toLowerCase()]);
    }
    final label = switch (key) {
      'PENDING' => context.tr('Pending', 'நிலுவையில்'),
      'ACCEPTED' => context.tr('Accepted', 'ஏற்றவை'),
      'REJECTED' => context.tr('Rejected', 'நிராகரித்தவை'),
      'WITHDRAWN' => context.tr('Withdrawn', 'விலகியவை'),
      'COMPLETED' => context.tr('Completed', 'முடிந்தவை'),
      _ => key,
    };
    return count != null ? '$label ($count)' : label;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final status = _tabKeys[_tabController.index];
      final res = await ref
          .read(ownerRepositoryProvider)
          .getEventApplications(widget.eventId, status: status);
      if (!mounted) return;
      setState(() {
        _eventSummary = Map<String, dynamic>.from(res['eventSummary'] as Map);
        _apps = res['applications'] as List<EventApplicationModel>;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _accept(EventApplicationModel app) async {
    final workerName = app.worker?.fullName ?? context.tr('this worker', 'இந்தப் பணியாளர்');
    final ok = await showConfirmDialog(
      context,
      title: context.tr('Confirm Worker', 'பணியாளரை உறுதி செய்'),
      message: context.tr(
        'Accept $workerName and reserve 1 vacancy?',
        '$workerName என்பவரை ஏற்று 1 இடத்தை ஒதுக்கவா?',
      ),
      confirmLabel: context.tr('Accept', 'ஏற்கவும்'),
    );
    if (!ok) return;
    try {
      await ref.read(ownerRepositoryProvider).acceptApplication(app.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(context.tr('Worker accepted!', 'பணியாளர் ஏற்கப்பட்டார்!')),
          backgroundColor: AppColors.success,
        ),
      );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _reject(EventApplicationModel app) async {
    final reason = await showReasonDialog(
      context,
      title: context.tr('Reject Application', 'விண்ணப்பத்தை நிராகரி'),
      hint: context.tr(
        'Optional reason for the worker...',
        'பணியாளருக்கான காரணம் (விருப்பம்)...',
      ),
      confirmLabel: context.tr('Reject', 'நிராகரி'),
      requiredReason: false,
    );
    if (reason == null) return;
    try {
      await ref.read(ownerRepositoryProvider).rejectApplication(app.id, reason: reason);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr('Application rejected', 'விண்ணப்பம் நிராகரிக்கப்பட்டது'),
          ),
        ),
      );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  void _showWorkerProfile(EventApplicationModel app) {
    final w = app.worker;
    if (w == null) return;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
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
              Row(
                children: [
                  CircleAvatar(
                    radius: 28,
                    backgroundColor: AppColors.primaryGreenLight,
                    backgroundImage:
                        w.profileImageUrl != null ? NetworkImage(w.profileImageUrl!) : null,
                    child: w.profileImageUrl == null
                        ? const Icon(Icons.person_rounded, color: AppColors.primaryGreen)
                        : null,
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(w.fullName,
                            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                        Text(
                          '${w.currentLocation} • ${w.experienceYears} ${context.tr('yrs exp', 'ஆண்டு அனுபவம்')}',
                          style: const TextStyle(color: AppColors.textMuted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const Divider(height: 24),
              if (app.appliedRoleName != null) ...[
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: AppColors.primaryGreenLight,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    '${context.tr('Applied Role', 'விண்ணப்பித்த பணி')}: ${context.l10n.category(app.appliedRoleName!)}${app.appliedSalary != null ? ' • ₹${app.appliedSalary!.toStringAsFixed(0)}' : ''}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      color: AppColors.primaryGreenDark,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (w.previousExperience != null && w.previousExperience!.isNotEmpty) ...[
                Text(
                  context.tr('Experience', 'அனுபவம்'),
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(w.previousExperience!),
                const SizedBox(height: 12),
              ],
              if (w.categories.isNotEmpty) ...[
                Text(
                  context.tr('Work Categories', 'பணி பிரிவுகள்'),
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: w.categories
                      .map((c) => Chip(label: Text(context.l10n.category(c))))
                      .toList(),
                ),
                const SizedBox(height: 12),
              ],
              if (w.languagesKnown.isNotEmpty) ...[
                Text(
                  '${context.tr('Languages', 'மொழிகள்')}: ${w.languagesKnown.map((l) => context.l10n.languageName(l)).join(', ')}',
                ),
                const SizedBox(height: 12),
              ],
              if (w.canContactDirectly && w.mobileNumber != null)
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => ContactLauncher.callNumber(context, w.mobileNumber!),
                        icon: const Icon(Icons.call_rounded),
                        label: Text(context.tr('Call', 'அழை')),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => ContactLauncher.openWhatsApp(
                          context,
                          phone: w.mobileNumber!,
                          message:
                              'Hello ${w.fullName}, regarding your Cateringzy confirmation for ${_eventSummary?['title'] ?? 'our event'}.',
                        ),
                        icon: const Icon(Icons.chat_rounded),
                        label: Text(context.tr('WhatsApp', 'வாட்ஸ்அப்')),
                      ),
                    ),
                  ],
                )
              else
                Text(
                  w.mobileNumber != null
                      ? context.tr(
                          'Contact: ${w.mobileNumber} (Full number unlocks upon acceptance)',
                          'தொடர்பு: ${w.mobileNumber} (ஏற்ற பிறகு முழு எண் தெரியும்)',
                        )
                      : context.tr(
                          'Contact number hidden for ${app.status.toLowerCase()} applications',
                          'இந்த நிலை விண்ணப்பத்திற்கு தொடர்பு எண் மறைக்கப்பட்டுள்ளது',
                        ),
                  style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                ),
            ],
          ),
        ),
      ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final req = JsonParser.toInt(_eventSummary?['workersRequired']);
    final conf = JsonParser.toInt(_eventSummary?['confirmedWorkersCount']);
    final rem = JsonParser.toInt(_eventSummary?['remainingVacancies']);
    final activeLabel = _tabLabel(context, _tabKeys[_tabController.index]);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _eventSummary?['title']?.toString() ??
              context.tr('Manage Applications', 'விண்ணப்பங்களை நிர்வகி'),
          overflow: TextOverflow.ellipsis,
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(48),
          child: Container(
            alignment: Alignment.centerLeft,
            decoration: const BoxDecoration(
              color: AppColors.white,
              border: Border(bottom: BorderSide(color: AppColors.border)),
            ),
            child: TabBar(
              controller: _tabController,
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              labelColor: AppColors.primaryGreen,
              unselectedLabelColor: AppColors.textMuted,
              labelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
              indicatorColor: AppColors.primaryGreen,
              indicatorWeight: 3,
              tabs: _tabKeys.map((k) => Tab(text: _tabLabel(context, k))).toList(),
            ),
          ),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            if (_eventSummary != null)
              Container(
                margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.cardPeach,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.asset(
                        AppImages.cardApplicants,
                        width: 50,
                        height: 50,
                        fit: BoxFit.cover,
                        alignment: Alignment.topCenter,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Text(
                                  context.tr(
                                    'Confirmed: $conf / $req workers',
                                    'உறுதி: $conf / $req பணியாளர்கள்',
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.textDark,
                                  ),
                                ),
                              ),
                              Text(
                                context.tr('$rem left', '$rem காலி'),
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  color: rem == 0 ? AppColors.error : AppColors.primaryGreen,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          LinearProgressIndicator(
                            value: req > 0 ? (conf / req).clamp(0.0, 1.0) : 0,
                            backgroundColor: AppColors.white,
                            color: AppColors.primaryGreen,
                            minHeight: 7,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          if (_eventSummary?['statusCounts'] is Map) ...[
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: [
                                _MiniStatusCountPill(
                                  label: context.tr('Pending', 'நிலுவையில்'),
                                  count: JsonParser.toInt(
                                      (_eventSummary!['statusCounts'] as Map)['pending']),
                                  color: AppColors.warning,
                                ),
                                _MiniStatusCountPill(
                                  label: context.tr('Accepted', 'ஏற்றவை'),
                                  count: JsonParser.toInt(
                                      (_eventSummary!['statusCounts'] as Map)['accepted']),
                                  color: AppColors.success,
                                ),
                                _MiniStatusCountPill(
                                  label: context.tr('Rejected', 'நிராகரித்தவை'),
                                  count: JsonParser.toInt(
                                      (_eventSummary!['statusCounts'] as Map)['rejected']),
                                  color: AppColors.error,
                                ),
                              ],
                            ),
                          ],
                          if (_eventSummary?['roleRequirements'] is List &&
                              (_eventSummary!['roleRequirements'] as List).isNotEmpty) ...[
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: (_eventSummary!['roleRequirements'] as List)
                                  .whereType<Map>()
                                  .map(
                                    (r) => Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: AppColors.white,
                                        borderRadius: BorderRadius.circular(10),
                                        border: Border.all(color: AppColors.border),
                                      ),
                                      child: Text(
                                        '${context.l10n.category(r['categoryName']?.toString() ?? '')}: ${r['confirmedCount'] ?? 0}/${r['workersNeeded'] ?? 0} • ₹${r['salaryAmount'] ?? ''}',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: AppColors.primaryGreenDark,
                                        ),
                                      ),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: _load,
                child: _loading
                    ? const SkeletonListView()
                    : _error != null
                        ? RefreshableStateContainer(
                            child: ErrorStateView(message: _error!, onRetry: _load),
                          )
                        : _apps.isEmpty
                            ? RefreshableStateContainer(
                                child: EmptyStateView(
                                  icon: Icons.people_outline_rounded,
                                  title: context.tr(
                                    'No $activeLabel Applicants',
                                    '$activeLabel விண்ணப்பதாரர்கள் இல்லை',
                                  ),
                                  subtitle: context.tr(
                                    'Applications matching this status will appear here.',
                                    'இந்த நிலைக்குப் பொருந்தும் விண்ணப்பங்கள் இங்கே தோன்றும்.',
                                  ),
                                ),
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _apps.length,
                                separatorBuilder: (_, __) => const SizedBox(height: 12),
                                itemBuilder: (_, i) {
                                  final app = _apps[i];
                                  final w = app.worker;
                                  return Card(
                                    child: Padding(
                                      padding: const EdgeInsets.all(14),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              CircleAvatar(
                                                radius: 22,
                                                backgroundColor: AppColors.primaryGreenLight,
                                                backgroundImage: w?.profileImageUrl != null
                                                    ? NetworkImage(w!.profileImageUrl!)
                                                    : null,
                                                child: w?.profileImageUrl == null
                                                    ? const Icon(Icons.person_rounded,
                                                        color: AppColors.primaryGreen)
                                                    : null,
                                              ),
                                              const SizedBox(width: 12),
                                              Expanded(
                                                flex: 3,
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      w?.fullName ??
                                                          context.tr('Worker', 'பணியாளர்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                          fontSize: 15.5,
                                                          fontWeight: FontWeight.w700),
                                                    ),
                                                    const SizedBox(height: 2),
                                                    Text(
                                                      '${w?.experienceYears ?? 0} ${context.tr('yrs exp', 'ஆண்டு அனுபவம்')} • ${w?.currentLocation ?? ''}',
                                                      maxLines: 2,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                          fontSize: 12.5,
                                                          color: AppColors.textMuted),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              Flexible(
                                                flex: 2,
                                                child: StatusBadge(status: app.status),
                                              ),
                                            ],
                                          ),
                                          if (app.appliedRoleName != null) ...[
                                            const SizedBox(height: 8),
                                            Container(
                                              padding: const EdgeInsets.symmetric(
                                                  horizontal: 9, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: AppColors.accentGoldLight,
                                                borderRadius: BorderRadius.circular(10),
                                                border: Border.all(
                                                  color: AppColors.accentGold
                                                      .withValues(alpha: 0.45),
                                                ),
                                              ),
                                              child: Text(
                                                '${context.tr('Applied for', 'விண்ணப்பித்த பணி')}: ${context.l10n.category(app.appliedRoleName!)}${app.appliedSalary != null ? ' • ₹${app.appliedSalary!.toStringAsFixed(0)}' : ''}',
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w700,
                                                  color: AppColors.textDark,
                                                ),
                                              ),
                                            ),
                                          ],
                                          if (w != null && w.categories.isNotEmpty) ...[
                                            const SizedBox(height: 8),
                                            Text(
                                              w.categories
                                                  .map((c) => context.l10n.category(c))
                                                  .join(' • '),
                                              style: const TextStyle(
                                                  fontSize: 12.5, color: AppColors.primaryGreen),
                                            ),
                                          ],
                                          const SizedBox(height: 8),
                                          Row(
                                            children: [
                                              Expanded(
                                                child: Text(
                                                  '${context.tr('Applied', 'விண்ணப்பித்தது')}: ${DateFormatter.formatDateTime(app.appliedAt)}',
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(
                                                      fontSize: 12, color: AppColors.textLight),
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              TextButton.icon(
                                                onPressed: () => _showWorkerProfile(app),
                                                style: TextButton.styleFrom(
                                                  padding: const EdgeInsets.symmetric(
                                                      horizontal: 8, vertical: 4),
                                                  visualDensity: VisualDensity.compact,
                                                ),
                                                icon: const Icon(Icons.badge_outlined, size: 16),
                                                label: Text(
                                                  context.tr('Profile', 'சுயவிவரம்'),
                                                ),
                                              ),
                                            ],
                                          ),
                                          if (w?.mobileNumber != null) ...[
                                            const SizedBox(height: 6),
                                            Container(
                                              padding: const EdgeInsets.symmetric(
                                                  horizontal: 10, vertical: 6),
                                              decoration: BoxDecoration(
                                                color: AppColors.primaryGreenLight
                                                    .withValues(alpha: 0.55),
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: Row(
                                                children: [
                                                  const Icon(Icons.phone_rounded,
                                                      size: 16,
                                                      color: AppColors.primaryGreen),
                                                  const SizedBox(width: 6),
                                                  Expanded(
                                                    child: Text(
                                                      w!.mobileNumber!,
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                        fontSize: 13,
                                                        fontWeight: FontWeight.w700,
                                                        color: AppColors.textDark,
                                                      ),
                                                    ),
                                                  ),
                                                  if (app.status == 'PENDING' &&
                                                      w.canContactDirectly) ...[
                                                    IconButton(
                                                      tooltip: context.tr('Call', 'அழை'),
                                                      padding: EdgeInsets.zero,
                                                      constraints: const BoxConstraints(
                                                          minWidth: 34, minHeight: 34),
                                                      icon: const Icon(Icons.call_rounded,
                                                          size: 19,
                                                          color: AppColors.primaryGreen),
                                                      onPressed: () =>
                                                          ContactLauncher.callNumber(
                                                              context, w.mobileNumber!),
                                                    ),
                                                    IconButton(
                                                      tooltip: context.tr(
                                                          'WhatsApp', 'வாட்ஸ்அப்'),
                                                      padding: EdgeInsets.zero,
                                                      constraints: const BoxConstraints(
                                                          minWidth: 34, minHeight: 34),
                                                      icon: const Icon(Icons.chat_rounded,
                                                          size: 19,
                                                          color: AppColors.success),
                                                      onPressed: () =>
                                                          ContactLauncher.openWhatsApp(
                                                        context,
                                                        phone: w.mobileNumber!,
                                                        message:
                                                            'Hello ${w.fullName}, regarding your application for ${_eventSummary?['title'] ?? 'our event'}.',
                                                      ),
                                                    ),
                                                  ],
                                                ],
                                              ),
                                            ),
                                          ],
                                          if (app.rejectionReason != null &&
                                              app.rejectionReason!.trim().isNotEmpty) ...[
                                            const SizedBox(height: 6),
                                            Text(
                                              '${context.tr('Reason', 'காரணம்')}: ${app.rejectionReason!}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: AppColors.error,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ],
                                          if (app.status == 'PENDING') ...[
                                            const SizedBox(height: 12),
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: OutlinedButton(
                                                    onPressed: () => _reject(app),
                                                    style: OutlinedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      foregroundColor: AppColors.error,
                                                      side: const BorderSide(
                                                          color: AppColors.error),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    child: Text(
                                                      context.tr('Reject', 'நிராகரி'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                                const SizedBox(width: 10),
                                                Expanded(
                                                  child: ElevatedButton(
                                                    onPressed:
                                                        rem > 0 ? () => _accept(app) : null,
                                                    style: ElevatedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    child: Text(
                                                      context.tr('Accept', 'ஏற்கவும்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ] else if (app.status == 'REJECTED') ...[
                                            const SizedBox(height: 12),
                                            SizedBox(
                                              width: double.infinity,
                                              child: ElevatedButton.icon(
                                                onPressed: rem > 0 ? () => _accept(app) : null,
                                                style: ElevatedButton.styleFrom(
                                                  minimumSize: const Size(0, 40),
                                                  shape: RoundedRectangleBorder(
                                                    borderRadius: BorderRadius.circular(24),
                                                  ),
                                                ),
                                                icon: const Icon(Icons.check_circle_outline_rounded,
                                                    size: 18),
                                                label: Text(
                                                  context.tr(
                                                    'Accept Worker Again',
                                                    'மீண்டும் ஏற்றுக்கொள்',
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ] else if (w != null &&
                                              w.canContactDirectly &&
                                              w.mobileNumber != null) ...[
                                            const SizedBox(height: 12),
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: OutlinedButton.icon(
                                                    onPressed: () => ContactLauncher.callNumber(
                                                        context, w.mobileNumber!),
                                                    style: OutlinedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    icon: const Icon(Icons.call_rounded,
                                                        size: 16),
                                                    label: Text(
                                                      context.tr('Call', 'அழை'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                                const SizedBox(width: 10),
                                                Expanded(
                                                  child: ElevatedButton.icon(
                                                    onPressed: () => ContactLauncher.openWhatsApp(
                                                      context,
                                                      phone: w.mobileNumber!,
                                                      message:
                                                          'Hello ${w.fullName}, regarding ${_eventSummary?['title'] ?? 'the catering event'}.',
                                                    ),
                                                    style: ElevatedButton.styleFrom(
                                                      minimumSize: const Size(0, 40),
                                                      padding: const EdgeInsets.symmetric(
                                                          horizontal: 12),
                                                      shape: RoundedRectangleBorder(
                                                          borderRadius:
                                                              BorderRadius.circular(24)),
                                                    ),
                                                    icon: const Icon(Icons.chat_rounded,
                                                        size: 16),
                                                    label: Text(
                                                      context.tr('WhatsApp', 'வாட்ஸ்அப்'),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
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

class _MiniStatusCountPill extends StatelessWidget {
  final String label;
  final int count;
  final Color color;

  const _MiniStatusCountPill({
    required this.label,
    required this.count,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: AppColors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(
        '$label: $count',
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}
