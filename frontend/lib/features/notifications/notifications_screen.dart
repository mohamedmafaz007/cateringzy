import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/constants/app_constants.dart';
import '../../core/l10n/app_l10n.dart';
import '../../core/utils/date_formatter.dart';
import '../../core/widgets/state_views.dart';
import '../../data/models/event_models.dart';
import '../../data/repositories/shared_repository.dart';
import '../authentication/providers/auth_provider.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _loading = true;
  String? _error;
  List<NotificationItemModel> _items = [];
  int _unreadCount = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(sharedRepositoryProvider).getNotifications();
      if (!mounted) return;
      setState(() {
        _items = res.items;
        _unreadCount = res.unreadCount;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAllRead() async {
    await ref.read(sharedRepositoryProvider).markAllNotificationsRead();
    _load();
  }

  Future<void> _handleTap(NotificationItemModel item) async {
    if (!item.isRead) {
      await ref.read(sharedRepositoryProvider).markNotificationRead(item.id);
    }
    if (!mounted) return;

    final data = item.data;
    final user = ref.read(authProvider).user;
    final eventId = data?['eventId']?.toString();
    final screen = data?['screen']?.toString();

    if (user?.isOwner == true) {
      if (eventId != null && screen == 'owner_applications') {
        context.push('/owner/events/$eventId/applications');
      } else {
        context.go('/owner/events');
      }
    } else if (user?.isWorker == true) {
      if (eventId != null && screen == 'worker_event_details') {
        context.push('/worker/events/$eventId');
      } else if (screen == 'worker_my_work') {
        context.go('/worker/my-work?tab=ACCEPTED');
      } else if (eventId != null) {
        context.push('/worker/events/$eventId');
      }
    }
    _load();
  }

  IconData _iconForType(String type) {
    final upper = type.toUpperCase();
    if (upper.contains('ACCEPT')) return Icons.check_circle_rounded;
    if (upper.contains('REJECT') || upper.contains('CANCEL')) {
      return Icons.cancel_rounded;
    }
    if (upper.contains('REMINDER')) return Icons.alarm_rounded;
    if (upper.contains('EVENT')) return Icons.celebration_rounded;
    return Icons.notifications_active_rounded;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _unreadCount > 0
              ? '${context.tr('Notifications', 'அறிவிப்புகள்')} ($_unreadCount)'
              : context.tr('Notifications', 'அறிவிப்புகள்'),
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (_unreadCount > 0)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: TextButton(
                onPressed: _markAllRead,
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                ),
                child: Text(
                  context.tr('Mark All Read', 'அனைத்தும் படி'),
                ),
              ),
            ),
        ],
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
                            icon: Icons.notifications_off_outlined,
                            title: context.tr(
                              'No Notifications Yet',
                              'இன்னும் அறிவிப்புகள் இல்லை',
                            ),
                            subtitle: context.tr(
                              'Updates about applications, acceptances, and event changes will appear here.',
                              'விண்ணப்பங்கள், ஏற்புகள் மற்றும் நிகழ்வு மாற்றங்கள் பற்றிய தகவல்கள் இங்கே வரும்.',
                            ),
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _items.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            final item = _items[i];
                            return Card(
                              color: item.isRead
                                  ? AppColors.white
                                  : AppColors.primaryGreenLight.withValues(alpha: 0.45),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(20),
                                onTap: () => _handleTap(item),
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      CircleAvatar(
                                        radius: 21,
                                        backgroundColor: item.isRead
                                            ? AppColors.surfaceVariant
                                            : AppColors.primaryGreen,
                                        child: Icon(
                                          _iconForType(item.type),
                                          color: item.isRead
                                              ? AppColors.textMuted
                                              : AppColors.white,
                                          size: 20,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: Text(
                                                    item.title,
                                                    maxLines: 2,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: TextStyle(
                                                      fontSize: 14.5,
                                                      fontWeight: item.isRead
                                                          ? FontWeight.w700
                                                          : FontWeight.w800,
                                                      color: AppColors.textDark,
                                                    ),
                                                  ),
                                                ),
                                                if (!item.isRead)
                                                  Container(
                                                    width: 8,
                                                    height: 8,
                                                    margin:
                                                        const EdgeInsets.only(left: 6),
                                                    decoration: const BoxDecoration(
                                                      color: AppColors.primaryGreen,
                                                      shape: BoxShape.circle,
                                                    ),
                                                  ),
                                              ],
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              item.body,
                                              style: const TextStyle(
                                                fontSize: 13,
                                                color: AppColors.textMuted,
                                                height: 1.35,
                                              ),
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              DateFormatter.formatDateTime(
                                                  item.createdAt),
                                              style: const TextStyle(
                                                fontSize: 11.5,
                                                color: AppColors.textLight,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
        ),
      ),
    );
  }
}
