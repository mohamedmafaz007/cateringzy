import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/promo_cards.dart';
import '../../../core/widgets/state_views.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/owner_repository.dart';
import '../../authentication/providers/auth_provider.dart';

class OwnerEventsScreen extends ConsumerStatefulWidget {
  const OwnerEventsScreen({super.key});

  @override
  ConsumerState<OwnerEventsScreen> createState() => _OwnerEventsScreenState();
}

class _OwnerEventsScreenState extends ConsumerState<OwnerEventsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  static const _tabKeys = [
    'UPCOMING',
    'ONGOING',
    'DRAFT',
    'COMPLETED',
    'CANCELLED',
  ];

  bool _loading = true;
  String? _error;
  List<EventModel> _events = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _tabKeys.length, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) {
        _loadEvents();
      }
    });
    _loadEvents();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  String _tabLabel(BuildContext context, String key) {
    return switch (key) {
      'UPCOMING' => context.tr('Upcoming', 'வரவிருக்கும்'),
      'ONGOING' => context.tr('Ongoing', 'நடைபெறுபவை'),
      'DRAFT' => context.tr('Drafts', 'வரைவுகள்'),
      'COMPLETED' => context.tr('Completed', 'முடிந்தவை'),
      'CANCELLED' => context.tr('Cancelled', 'ரத்து'),
      _ => key,
    };
  }

  Future<void> _loadEvents() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final tabKey = _tabKeys[_tabController.index];
      final list = await ref.read(ownerRepositoryProvider).getMyEvents(tab: tabKey);
      if (mounted) setState(() => _events = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _runAction(Future<void> Function() action, String successMsg) async {
    try {
      await action();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(successMsg), backgroundColor: AppColors.success),
      );
      _loadEvents();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeTabLabel = _tabLabel(context, _tabKeys[_tabController.index]);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          context.tr('My Catering Events', 'என் கேட்டரிங் நிகழ்வுகள்'),
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton.icon(
              onPressed: () async {
                await context.push('/owner/events/create');
                _loadEvents();
              },
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primaryGreen,
                minimumSize: const Size(0, 38),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              ),
              icon: const Icon(Icons.add_rounded, size: 18),
              label: Text(context.tr('Host', 'உருவாக்கு')),
            ),
          ),
        ],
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
        child: RefreshIndicator(
          onRefresh: _loadEvents,
          child: _loading
              ? const SkeletonListView()
              : _error != null
                  ? RefreshableStateContainer(
                      child: ErrorStateView(message: _error!, onRetry: _loadEvents),
                    )
                  : _events.isEmpty
                      ? RefreshableStateContainer(
                          child: EmptyStateView(
                            icon: Icons.event_busy_rounded,
                            title: context.tr(
                              'No $activeTabLabel Events',
                              '$activeTabLabel நிகழ்வுகள் இல்லை',
                            ),
                            subtitle: context.tr(
                              'Host a new event or duplicate an earlier one.',
                              'புதிய நிகழ்வை உருவாக்கவும் அல்லது முந்தைய நிகழ்வை நகலெடுக்கவும்.',
                            ),
                            actionLabel: context.tr('Create Event', 'நிகழ்வை உருவாக்கு'),
                            onAction: () async {
                              await context.push('/owner/events/create');
                              _loadEvents();
                            },
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _events.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 14),
                          itemBuilder: (context, idx) => _OwnerEventCard(
                            event: _events[idx],
                            businessName: _events[idx].ownerBusinessName ??
                                ref.watch(authProvider).user?.ownerProfile?.businessName,
                            onApplications: () =>
                                context.push('/owner/events/${_events[idx].id}/applications'),
                            onAttendance: () =>
                                context.push('/owner/events/${_events[idx].id}/attendance'),
                            onEdit: () async {
                              await context.push('/owner/events/${_events[idx].id}/edit');
                              _loadEvents();
                            },
                            onPublish: () => _runAction(
                              () => ref
                                  .read(ownerRepositoryProvider)
                                  .publishEvent(_events[idx].id),
                              context.tr(
                                'Event published!',
                                'நிகழ்வு வெளியிடப்பட்டது!',
                              ),
                            ),
                            onTogglePause: () => _runAction(
                              () => ref
                                  .read(ownerRepositoryProvider)
                                  .togglePause(_events[idx].id),
                              _events[idx].status == 'PAUSED'
                                  ? context.tr(
                                      'Applications resumed',
                                      'விண்ணப்பங்கள் மீண்டும் தொடங்கப்பட்டன',
                                    )
                                  : context.tr(
                                      'Applications paused',
                                      'விண்ணப்பங்கள் தற்காலிகமாக நிறுத்தப்பட்டன',
                                    ),
                            ),
                            onMarkOngoing: () => _runAction(
                              () => ref
                                  .read(ownerRepositoryProvider)
                                  .markOngoing(_events[idx].id),
                              context.tr(
                                'Event marked as ongoing',
                                'நிகழ்வு நடைபெறுவதாக குறிக்கப்பட்டது',
                              ),
                            ),
                            onDuplicate: () => _runAction(
                              () => ref
                                  .read(ownerRepositoryProvider)
                                  .duplicateEvent(_events[idx].id),
                              context.tr(
                                'Event duplicated into Drafts',
                                'நிகழ்வு வரைவுகளில் நகலெடுக்கப்பட்டது',
                              ),
                            ),
                            onCancel: () async {
                              final reason = await showReasonDialog(
                                context,
                                title: context.tr('Cancel Event', 'நிகழ்வை ரத்து செய்'),
                                hint: context.tr(
                                  'Provide cancellation reason for workers...',
                                  'பணியாளர்களுக்கு ரத்து செய்வதற்கான காரணத்தை குறிப்பிடவும்...',
                                ),
                                confirmLabel: context.tr('Cancel Event', 'ரத்து செய்'),
                              );
                              if (reason != null && context.mounted) {
                                await _runAction(
                                  () => ref
                                      .read(ownerRepositoryProvider)
                                      .cancelEvent(_events[idx].id, reason),
                                  context.tr(
                                    'Event cancelled and applicants notified',
                                    'நிகழ்வு ரத்து செய்யப்பட்டு விண்ணப்பதாரர்களுக்கு தெரிவிக்கப்பட்டது',
                                  ),
                                );
                              }
                            },
                          ),
                        ),
        ),
      ),
    );
  }
}

class _OwnerEventCard extends StatelessWidget {
  final EventModel event;
  final String? businessName;
  final VoidCallback onApplications;
  final VoidCallback onAttendance;
  final VoidCallback onEdit;
  final VoidCallback onPublish;
  final VoidCallback onTogglePause;
  final VoidCallback onMarkOngoing;
  final VoidCallback onDuplicate;
  final VoidCallback onCancel;

  const _OwnerEventCard({
    required this.event,
    this.businessName,
    required this.onApplications,
    required this.onAttendance,
    required this.onEdit,
    required this.onPublish,
    required this.onTogglePause,
    required this.onMarkOngoing,
    required this.onDuplicate,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final canManageStaff = event.status != 'DRAFT';
    final isEditable = event.status != 'COMPLETED' && event.status != 'CANCELLED';

    return EventPhotoCard(
      title: event.title,
      subtitle: businessName,
      categoryLabel: event.eventCategoryName ?? event.city,
      statusBadge: event.status,
      dateLabel:
          '${DateFormatter.formatDate(event.eventDate)} • ${DateFormatter.formatTimeRange12h(event.startTime, event.endTime)}',
      locationLabel: '${event.venueName}, ${event.city}',
      salaryAmount: event.salaryAmount,
      salaryBasis: event.salaryBasis,
      salaryLabelOverride: event.salarySummary(
        context.l10n.salaryBasis(event.salaryBasis),
      ),
      roleTags: event.roleRequirements
          .map(
            (r) =>
                '${context.l10n.category(r.categoryName)}: ${r.confirmedCount}/${r.workersNeeded} • ₹${r.salaryAmount.toStringAsFixed(0)}',
          )
          .toList(),
      foodAvailable: event.foodAvailable,
      uniformAvailable: event.uniformAvailable,
      onTap: canManageStaff ? onApplications : onEdit,
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  context.tr(
                    '${event.confirmedWorkersCount}/${event.workersRequired} confirmed (${event.remainingVacancies} left)',
                    '${event.confirmedWorkersCount}/${event.workersRequired} உறுதி (${event.remainingVacancies} காலி)',
                  ),
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.primaryGreen,
                  ),
                ),
              ),
              PopupMenuButton<String>(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                icon: const Icon(Icons.more_horiz_rounded, color: AppColors.textMuted),
                onSelected: (value) {
                  switch (value) {
                    case 'edit':
                      onEdit();
                      break;
                    case 'publish':
                      onPublish();
                      break;
                    case 'pause':
                      onTogglePause();
                      break;
                    case 'ongoing':
                      onMarkOngoing();
                      break;
                    case 'duplicate':
                      onDuplicate();
                      break;
                    case 'cancel':
                      onCancel();
                      break;
                  }
                },
                itemBuilder: (_) => [
                  if (isEditable)
                    PopupMenuItem(
                      value: 'edit',
                      child: Text(context.tr('Edit Event', 'நிகழ்வைத் திருத்து')),
                    ),
                  if (event.status == 'DRAFT')
                    PopupMenuItem(
                      value: 'publish',
                      child: Text(context.tr('Publish Now', 'இப்போது வெளியிடு')),
                    ),
                  if (event.status == 'PUBLISHED' || event.status == 'PAUSED')
                    PopupMenuItem(
                      value: 'pause',
                      child: Text(
                        event.status == 'PAUSED'
                            ? context.tr('Resume Applications', 'விண்ணப்பங்களைத் தொடர்')
                            : context.tr('Pause Applications', 'விண்ணப்பங்களை நிறுத்து'),
                      ),
                    ),
                  if (event.status == 'PUBLISHED' || event.status == 'PAUSED')
                    PopupMenuItem(
                      value: 'ongoing',
                      child: Text(context.tr('Mark Ongoing', 'நடைபெறுகிறது என குறி')),
                    ),
                  PopupMenuItem(
                    value: 'duplicate',
                    child: Text(context.tr('Duplicate Event', 'நிகழ்வை நகலெடு')),
                  ),
                  if (isEditable)
                    PopupMenuItem(
                      value: 'cancel',
                      child: Text(
                        context.tr('Cancel Event', 'நிகழ்வை ரத்து செய்'),
                        style: const TextStyle(color: AppColors.error),
                      ),
                    ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 6),
          LinearProgressIndicator(
            value: event.workersRequired > 0
                ? (event.confirmedWorkersCount / event.workersRequired).clamp(0.0, 1.0)
                : 0,
            backgroundColor: AppColors.surfaceVariant,
            color: AppColors.primaryGreen,
            minHeight: 6,
            borderRadius: BorderRadius.circular(6),
          ),
          if (event.cancellationReason != null && event.cancellationReason!.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              '${context.tr('Reason', 'காரணம்')}: ${event.cancellationReason}',
              style: const TextStyle(fontSize: 12.5, color: AppColors.error),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              if (canManageStaff) ...[
                Expanded(
                  child: OutlinedButton(
                    onPressed: onApplications,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 42),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                    ),
                    child: Text(
                      '${context.tr('Applicants', 'விண்ணப்பங்கள்')} (${event.totalApplications})',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ElevatedButton(
                    onPressed: onAttendance,
                    style: ElevatedButton.styleFrom(
                      minimumSize: const Size(0, 42),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                    ),
                    child: Text(
                      context.tr('Attendance', 'வருகை'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ] else ...[
                Expanded(
                  child: OutlinedButton(
                    onPressed: onEdit,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 42),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                    ),
                    child: Text(
                      context.tr('Edit Draft', 'வரைவைத் திருத்து'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ElevatedButton(
                    onPressed: onPublish,
                    style: ElevatedButton.styleFrom(
                      minimumSize: const Size(0, 42),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                    ),
                    child: Text(
                      context.tr('Publish', 'வெளியிடு'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
