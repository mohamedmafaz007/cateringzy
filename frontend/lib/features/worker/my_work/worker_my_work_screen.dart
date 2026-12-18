import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/contact_launcher.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/promo_cards.dart';
import '../../../core/widgets/state_views.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/worker_repository.dart';

class WorkerMyWorkScreen extends ConsumerStatefulWidget {
  final String? initialTab;
  const WorkerMyWorkScreen({super.key, this.initialTab});

  @override
  ConsumerState<WorkerMyWorkScreen> createState() => _WorkerMyWorkScreenState();
}

class _WorkerMyWorkScreenState extends ConsumerState<WorkerMyWorkScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  static const _tabKeys = [
    'PENDING',
    'ACCEPTED',
    'UPCOMING',
    'ONGOING',
    'COMPLETED',
    'CANCELLED',
  ];

  bool _loading = true;
  String? _error;
  List<EventApplicationModel> _items = [];

  int _indexForTab(String? tab) {
    if (tab == null) return 0;
    final idx = _tabKeys.indexOf(tab.toUpperCase());
    return idx >= 0 ? idx : 0;
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: _tabKeys.length,
      vsync: this,
      initialIndex: _indexForTab(widget.initialTab),
    );
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) _load();
    });
    _load();
  }

  @override
  void didUpdateWidget(covariant WorkerMyWorkScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialTab != oldWidget.initialTab && widget.initialTab != null) {
      final nextIndex = _indexForTab(widget.initialTab);
      if (nextIndex != _tabController.index) {
        _tabController.animateTo(nextIndex);
        _load();
      }
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  String _tabLabel(BuildContext context, String key) {
    return switch (key) {
      'PENDING' => context.tr('Pending', 'நிலுவையில்'),
      'ACCEPTED' => context.tr('Accepted', 'ஏற்றவை'),
      'UPCOMING' => context.tr('Upcoming', 'வரவிருக்கும்'),
      'ONGOING' => context.tr('Ongoing', 'நடைபெறுபவை'),
      'COMPLETED' => context.tr('Completed', 'முடிந்தவை'),
      'CANCELLED' => context.tr('Cancelled', 'ரத்து'),
      _ => key,
    };
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref
          .read(workerRepositoryProvider)
          .getMyWork(tab: _tabKeys[_tabController.index]);
      if (mounted) setState(() => _items = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _withdrawPending(EventApplicationModel app) async {
    final evTitle = app.event?.title ?? context.tr('this event', 'இந்த நிகழ்வு');
    final ok = await showConfirmDialog(
      context,
      title: context.tr('Withdraw Application', 'விண்ணப்பத்தைத் திரும்பப் பெறு'),
      message: context.tr(
        'Withdraw your pending application for "$evTitle"?',
        '"$evTitle" நிகழ்விற்கான விண்ணப்பத்தைத் திரும்பப் பெறவா?',
      ),
      confirmLabel: context.tr('Withdraw', 'திரும்பப் பெறு'),
      isDestructive: true,
    );
    if (!ok) return;
    try {
      await ref.read(workerRepositoryProvider).withdrawPending(app.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr('Application withdrawn', 'விண்ணப்பம் திரும்பப் பெறப்பட்டது'),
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

  Future<void> _cancelAccepted(EventApplicationModel app) async {
    final ev = app.event;
    final ownerName =
        ev?.ownerBusinessName ?? ev?.ownerFullName ?? context.tr('Catering Owner', 'கேட்டரிங் உரிமையாளர்');
    final ownerPhone = ev?.ownerMobileNumber;

    // Precaution popup: advise calling the catering owner once before cancelling
    final proceedToCancel = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: AppColors.warningLight,
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(
                Icons.phone_in_talk_rounded,
                color: AppColors.warning,
                size: 22,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                context.tr(
                  'Contact Catering Owner First',
                  'முதலில் உரிமையாளரை அழைக்கவும்',
                ),
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              context.tr(
                'Please contact $ownerName once before cancelling your confirmed shift so they can arrange a replacement on time.',
                'உறுதி செய்யப்பட்ட பணியை ரத்து செய்வதற்கு முன் $ownerName அவர்களை ஒருமுறை அழைத்துத் தெரிவிக்கவும்.',
              ),
              style: const TextStyle(
                fontSize: 13.5,
                color: AppColors.textMuted,
                height: 1.4,
              ),
            ),
            if (ownerPhone != null && ownerPhone.isNotEmpty) ...[
              const SizedBox(height: 14),
              ElevatedButton.icon(
                onPressed: () => ContactLauncher.callNumber(ctx, ownerPhone),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primaryGreen,
                  minimumSize: const Size(double.infinity, 44),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                icon: const Icon(Icons.call_rounded, size: 18),
                label: Text(
                  '${context.tr('Call Owner', 'உரிமையாளரை அழை')} ($ownerPhone)',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(context.tr('Keep Shift', 'வேண்டாம், வைத்திரு')),
          ),
          OutlinedButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 40),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              foregroundColor: AppColors.error,
              side: const BorderSide(color: AppColors.error),
            ),
            child: Text(context.tr('Continue to Cancel', 'ரத்து செய்யத் தொடர்')),
          ),
        ],
      ),
    );
    if (proceedToCancel != true || !mounted) return;

    final reason = await showReasonDialog(
      context,
      title: context.tr('Cancel Confirmed Shift', 'உறுதியான பணியை ரத்து செய்'),
      hint: context.tr(
        'Confirmed shifts require a clear cancellation reason for the catering owner...',
        'உறுதியான பணியை ரத்து செய்ய உரிமையாளருக்குத் தெளிவான காரணத்தை உள்ளிடவும்...',
      ),
      confirmLabel: context.tr('Cancel Shift', 'பணியை ரத்து செய்'),
      requiredReason: true,
    );
    if (reason == null) return;
    try {
      await ref.read(workerRepositoryProvider).cancelAccepted(app.id, reason: reason);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Shift cancelled and owner notified',
              'பணி ரத்து செய்யப்பட்டு உரிமையாளருக்குத் தெரிவிக்கப்பட்டது',
            ),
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

  @override
  Widget build(BuildContext context) {
    final activeLabel = _tabLabel(context, _tabKeys[_tabController.index]);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('My Work', 'என் பணிகள்')),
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
          onRefresh: _load,
          child: _loading
              ? const SkeletonListView()
              : _error != null
                  ? RefreshableStateContainer(
                      child: ErrorStateView(message: _error!, onRetry: _load),
                    )
                  : _items.isEmpty
                      ? RefreshableStateContainer(
                          child: EmptyStateView(
                            icon: Icons.work_outline_rounded,
                            title: context.tr(
                              'No $activeLabel Jobs',
                              '$activeLabel பணிகள் இல்லை',
                            ),
                            subtitle: context.tr(
                              'Browse available catering shifts in the Discover tab.',
                              'கிடைக்கும் கேட்டரிங் பணிகளைத் தேடு பகுதியில் பாருங்கள்.',
                            ),
                            actionLabel: context.tr('Discover Jobs', 'பணிகளைத் தேடு'),
                            onAction: () => context.go('/worker/discover'),
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _items.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 14),
                          itemBuilder: (_, i) {
                            final app = _items[i];
                            final ev = app.event;
                            if (ev == null) return const SizedBox.shrink();

                            final hasAttendance = app.attendanceStatus != null &&
                                app.attendanceStatus != 'UNMARKED';
                            final canWithdraw =
                                app.status == 'PENDING' && ev.status != 'CANCELLED';
                            final canManageAccepted = app.status == 'ACCEPTED' &&
                                ev.status != 'CANCELLED' &&
                                ev.status != 'COMPLETED';

                            return EventPhotoCard(
                              title: ev.title,
                              subtitle: ev.ownerBusinessName ??
                                  context.tr('Catering Service', 'கேட்டரிங் சேவை'),
                              categoryLabel: ev.eventCategoryName,
                              statusBadge:
                                  ev.status == 'CANCELLED' ? 'CANCELLED' : app.status,
                              dateLabel:
                                  '${DateFormatter.formatDate(ev.eventDate)} • ${DateFormatter.formatTime12h(ev.startTime)}',
                              locationLabel: '${ev.venueName}, ${ev.city}',
                              salaryAmount: app.appliedSalary ?? ev.salaryAmount,
                              salaryBasis: ev.salaryBasis,
                              roleTags: app.appliedRoleName != null
                                  ? [
                                      '${context.tr('Role', 'பணி')}: ${context.l10n.category(app.appliedRoleName!)}',
                                    ]
                                  : const [],
                              foodAvailable: ev.foodAvailable,
                              uniformAvailable: ev.uniformAvailable,
                              onTap: () => context.push('/worker/events/${ev.id}'),
                              footer: (hasAttendance || canWithdraw || canManageAccepted)
                                  ? Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        const Divider(height: 1, color: AppColors.border),
                                        const SizedBox(height: 10),
                                        if (hasAttendance)
                                          Padding(
                                            padding: const EdgeInsets.only(bottom: 8),
                                            child: Row(
                                              children: [
                                                Text(
                                                  '${context.tr('Attendance', 'வருகை')}: ',
                                                  style: const TextStyle(
                                                    fontSize: 12.5,
                                                    fontWeight: FontWeight.w600,
                                                    color: AppColors.textMuted,
                                                  ),
                                                ),
                                                StatusBadge(status: app.attendanceStatus!),
                                              ],
                                            ),
                                          ),
                                        if (canWithdraw)
                                          Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Expanded(
                                                child: Text(
                                                  '${context.tr('Applied', 'விண்ணப்பித்தது')} ${DateFormatter.formatDate(app.appliedAt)}',
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                    color: AppColors.textMuted,
                                                  ),
                                                ),
                                              ),
                                              OutlinedButton(
                                                onPressed: () => _withdrawPending(app),
                                                style: OutlinedButton.styleFrom(
                                                  minimumSize: const Size(0, 36),
                                                  padding: const EdgeInsets.symmetric(
                                                      horizontal: 14),
                                                  foregroundColor: AppColors.error,
                                                  side: const BorderSide(
                                                      color: AppColors.error),
                                                ),
                                                child: Text(
                                                  context.tr('Withdraw', 'திரும்பப் பெறு'),
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                ),
                                              ),
                                            ],
                                          ),
                                        if (canManageAccepted)
                                          Wrap(
                                            spacing: 8,
                                            runSpacing: 8,
                                            crossAxisAlignment: WrapCrossAlignment.center,
                                            children: [
                                              if (ev.ownerMobileNumber != null) ...[
                                                OutlinedButton.icon(
                                                  onPressed: () => ContactLauncher.callNumber(
                                                      context, ev.ownerMobileNumber!),
                                                  icon: const Icon(Icons.call_rounded,
                                                      size: 16),
                                                  label: Text(context.tr('Call', 'அழை')),
                                                  style: OutlinedButton.styleFrom(
                                                    minimumSize: const Size(0, 36),
                                                    padding: const EdgeInsets.symmetric(
                                                        horizontal: 12),
                                                    foregroundColor: AppColors.primaryGreen,
                                                    side: const BorderSide(
                                                        color: AppColors.primaryGreen),
                                                  ),
                                                ),
                                                OutlinedButton.icon(
                                                  onPressed: () =>
                                                      ContactLauncher.openWhatsApp(
                                                    context,
                                                    phone: ev.ownerMobileNumber!,
                                                    message:
                                                        'Hello, regarding my confirmed shift for ${ev.title}.',
                                                  ),
                                                  icon: const Icon(Icons.chat_rounded,
                                                      size: 16),
                                                  label: Text(
                                                    context.tr('WhatsApp', 'வாட்ஸ்அப்'),
                                                  ),
                                                  style: OutlinedButton.styleFrom(
                                                    minimumSize: const Size(0, 36),
                                                    padding: const EdgeInsets.symmetric(
                                                        horizontal: 12),
                                                    foregroundColor: AppColors.success,
                                                    side: const BorderSide(
                                                        color: AppColors.success),
                                                  ),
                                                ),
                                              ],
                                              TextButton(
                                                onPressed: () => _cancelAccepted(app),
                                                style: TextButton.styleFrom(
                                                  foregroundColor: AppColors.error,
                                                  padding: const EdgeInsets.symmetric(
                                                      horizontal: 10),
                                                ),
                                                child: Text(
                                                  context.tr('Cancel Shift', 'ரத்து செய்'),
                                                ),
                                              ),
                                            ],
                                          ),
                                      ],
                                    )
                                  : null,
                            );
                          },
                        ),
        ),
      ),
    );
  }
}
