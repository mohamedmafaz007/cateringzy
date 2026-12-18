import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/json_parser.dart';
import '../../../core/widgets/cateringzy_logo.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/promo_cards.dart';
import '../../../core/widgets/state_views.dart';
import '../../../data/models/event_models.dart';
import '../../../data/repositories/worker_repository.dart';

final workerDashboardProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  return ref.watch(workerRepositoryProvider).getDashboard();
});

class WorkerDashboardScreen extends ConsumerWidget {
  const WorkerDashboardScreen({super.key});

  String _cleanLocation(Map? worker, {required String fallback}) {
    final raw = worker?['currentLocation']?.toString().trim() ?? '';
    final isRawCoords = raw.toUpperCase().startsWith('GPS (') ||
        RegExp(r'^-?\d+\.\d+\s*,\s*-?\d+\.\d+$').hasMatch(raw);
    if (raw.isNotEmpty && !isRawCoords) return raw;
    final city = worker?['city']?.toString().trim() ?? '';
    if (city.isNotEmpty) return city;
    return fallback;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dashAsync = ref.watch(workerDashboardProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            const CateringzyLogo(size: 34),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Cateringzy',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                  ),
                  dashAsync.maybeWhen(
                    data: (d) => Text(
                      _cleanLocation(
                        d['worker'] as Map?,
                        fallback: context.tr('Worker Portal', 'பணியாளர் பகுதி'),
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.primaryGreen,
                      ),
                    ),
                    orElse: () => Text(
                      context.tr('Worker Portal', 'பணியாளர் பகுதி'),
                      style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          const Center(child: LanguageSwitcherPill()),
          const SizedBox(width: 4),
          dashAsync.maybeWhen(
            data: (d) {
              final summary = d['summary'] as Map<String, dynamic>? ?? {};
              final unread = JsonParser.toInt(summary['unreadNotifications']);
              return Stack(
                alignment: Alignment.center,
                children: [
                  IconButton(
                    icon: const Icon(Icons.notifications_none_rounded),
                    onPressed: () => context.push('/notifications'),
                  ),
                  if (unread > 0)
                    Positioned(
                      top: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.all(4),
                        decoration: const BoxDecoration(
                          color: AppColors.error,
                          shape: BoxShape.circle,
                        ),
                        child: Text(
                          unread > 9 ? '9+' : '$unread',
                          style: const TextStyle(
                            color: AppColors.white,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                ],
              );
            },
            orElse: () => IconButton(
              icon: const Icon(Icons.notifications_none_rounded),
              onPressed: () => context.push('/notifications'),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async => ref.invalidate(workerDashboardProvider),
          child: dashAsync.when(
            loading: () => const SkeletonListView(itemCount: 4),
            error: (err, _) => RefreshableStateContainer(
              child: ErrorStateView(
                message: err.toString(),
                onRetry: () => ref.invalidate(workerDashboardProvider),
              ),
            ),
            data: (data) {
              final worker = Map<String, dynamic>.from(data['worker'] as Map);
              final summary = Map<String, dynamic>.from(data['summary'] as Map);
              final recommended = (data['recommendedJobs'] as List<dynamic>? ?? [])
                  .map((e) => EventModel.fromJson(e as Map<String, dynamic>))
                  .toList();
              final latest = (data['latestJobs'] as List<dynamic>? ?? [])
                  .map((e) => EventModel.fromJson(e as Map<String, dynamic>))
                  .toList();
              final upcoming = (data['upcomingAcceptedEvents'] as List<dynamic>? ?? []);
              final pendingCount = JsonParser.toInt(summary['pendingApplications']);
              final upcomingCount = JsonParser.toInt(summary['upcomingAcceptedEvents']);
              final completedCount = JsonParser.toInt(summary['completedWork']);

              return ListView(
                padding: const EdgeInsets.fromLTRB(0, 14, 0, 32),
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          context.tr(
                            'Hello, ${worker['fullName'] ?? 'Worker'}',
                            'வணக்கம், ${worker['fullName'] ?? 'பணியாளர்'}',
                          ),
                          style: const TextStyle(
                            fontSize: 21,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textDark,
                            letterSpacing: -0.4,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          context.tr(
                            '${_cleanLocation(worker, fallback: 'Nearby')} • $completedCount shifts completed',
                            '${_cleanLocation(worker, fallback: 'அருகில்')} • $completedCount பணிகள் முடிந்தன',
                          ),
                          style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  // 1. Hero Visual Carousel
                  HeroBannerCarousel(
                    slides: [
                      HeroSlideData(
                        tag: context.tr('Catering Shifts', 'கேட்டரிங் பணிகள்'),
                        title: context.tr(
                          'Find top-paying\nevent shifts',
                          'சிறந்த ஊதியத்தில்\nநிகழ்வுப் பணிகள்',
                        ),
                        subtitle: context.tr(
                          'Weddings, receptions & VIP banquets near you.',
                          'உங்கள் அருகிலுள்ள திருமணம் & விருந்து நிகழ்வுகள்.',
                        ),
                        ctaLabel: context.tr('Browse jobs', 'பணிகளைத் தேடு'),
                        imageAsset: AppImages.heroChefBanner,
                        fallbackColor: AppColors.indigoHero,
                        ctaBackground: AppColors.accentGold,
                        ctaForeground: AppColors.textDark,
                        onTap: () => context.go('/worker/discover'),
                      ),
                      HeroSlideData(
                        tag: context.tr('Live Counters', 'லைவ் கவுண்டர்கள்'),
                        title: context.tr(
                          'Work with trusted\ncatering brands',
                          'நம்பகமான கேட்டரிங்\nநிறுவனங்களுடன் பணியாற்றுங்கள்',
                        ),
                        subtitle: context.tr(
                          'Apply directly with zero middleman fees.',
                          'இடைத்தரகர் கட்டணம் இன்றி நேரடியாக விண்ணப்பிக்கவும்.',
                        ),
                        ctaLabel: context.tr('Explore now', 'இப்போது பார்'),
                        imageAsset: AppImages.eventLiveCounter,
                        fallbackColor: const Color(0xFF2E2216),
                        ctaBackground: AppColors.accentGold,
                        ctaForeground: AppColors.textDark,
                        onTap: () => context.go('/worker/discover'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // 2. 2-Column Pastel Action Cards
                        IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(
                                child: PastelActionCard(
                                  backgroundColor: AppColors.cardPeach,
                                  imageAsset: AppImages.cardApplicants,
                                  title: context.tr('Pending requests', 'நிலுவை விண்ணப்பம்'),
                                  subtitle: context.tr(
                                    'Track your job applications',
                                    'உங்கள் விண்ணப்ப நிலையைப் பார்',
                                  ),
                                  badgeText: pendingCount > 0
                                      ? context.tr(
                                          '$pendingCount pending',
                                          '$pendingCount நிலுவை',
                                        )
                                      : null,
                                  badgeColor: AppColors.warning,
                                  onTap: () => context.go('/worker/my-work?tab=PENDING'),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: PastelActionCard(
                                  backgroundColor: AppColors.cardMint,
                                  imageAsset: AppImages.cardWorkerShifts,
                                  title: context.tr('Confirmed shifts', 'உறுதியான பணிகள்'),
                                  subtitle: context.tr(
                                    'View venue & owner contact',
                                    'இடம் & உரிமையாளர் தொடர்பு பார்',
                                  ),
                                  badgeText: context.tr(
                                    '$upcomingCount upcoming',
                                    '$upcomingCount வரவிருக்கும்',
                                  ),
                                  badgeColor: AppColors.primaryGreen,
                                  onTap: () => context.go('/worker/my-work?tab=ACCEPTED'),
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (upcoming.isNotEmpty) ...[
                          const SizedBox(height: 22),
                          Text(
                            context.tr(
                              'Your Upcoming Confirmed Shifts',
                              'உங்கள் வரவிருக்கும் உறுதியான பணிகள்',
                            ),
                            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 10),
                          ...upcoming.map((raw) {
                            final item = Map<String, dynamic>.from(raw as Map);
                            final ev = Map<String, dynamic>.from(item['event'] as Map);
                            final d =
                                DateTime.tryParse(ev['eventDate'].toString()) ?? DateTime.now();
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: Card(
                                color: AppColors.primaryGreenLight,
                                child: ListTile(
                                  contentPadding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 6),
                                  onTap: () => context.push('/worker/events/${ev['id']}'),
                                  leading: const CircleAvatar(
                                    backgroundColor: AppColors.primaryGreen,
                                    child: Icon(Icons.verified_rounded,
                                        color: AppColors.white, size: 20),
                                  ),
                                  title: Text(
                                    ev['title']?.toString() ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w800),
                                  ),
                                  subtitle: Text(
                                    '${DateFormatter.formatDate(d)} • ${DateFormatter.formatTimeRange12h(ev['startTime']?.toString() ?? '', ev['endTime']?.toString() ?? '')} • ${ev['city']}',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  trailing: const Icon(Icons.chevron_right_rounded),
                                ),
                              ),
                            );
                          }),
                        ],
                        const SizedBox(height: 22),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                context.tr(
                                  'Recommended Catering Jobs',
                                  'பரிந்துரைக்கப்பட்ட பணிகள்',
                                ),
                                style: const TextStyle(
                                    fontSize: 17, fontWeight: FontWeight.w800),
                              ),
                            ),
                            TextButton(
                              onPressed: () => context.go('/worker/discover'),
                              child: Text(context.tr('Browse All', 'அனைத்தையும் பார்')),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (recommended.isEmpty)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Text(
                                context.tr(
                                  'No matching jobs right now. Check the Discover tab for all cities.',
                                  'தற்போது பொருத்தமான பணிகள் இல்லை. அனைத்து நகரங்களையும் பார்க்க தேடு பகுதியைத் திறக்கவும்.',
                                ),
                                style: const TextStyle(color: AppColors.textMuted),
                              ),
                            ),
                          )
                        else
                          ...recommended.map((ev) => Padding(
                                padding: const EdgeInsets.only(bottom: 14),
                                child: _WorkerJobPhotoCard(
                                  event: ev,
                                  onTap: () => context.push('/worker/events/${ev.id}'),
                                ),
                              )),
                        if (latest.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          Text(
                            context.tr(
                              'Latest Published Jobs',
                              'புதிய கேட்டரிங் பணிகள்',
                            ),
                            style: const TextStyle(
                                fontSize: 17, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 10),
                          ...latest.take(5).map((ev) => Padding(
                                padding: const EdgeInsets.only(bottom: 14),
                                child: _WorkerJobPhotoCard(
                                  event: ev,
                                  onTap: () => context.push('/worker/events/${ev.id}'),
                                ),
                              )),
                        ],
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _WorkerJobPhotoCard extends StatelessWidget {
  final EventModel event;
  final VoidCallback onTap;
  const _WorkerJobPhotoCard({required this.event, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return EventPhotoCard(
      title: event.title,
      subtitle: event.ownerBusinessName ??
          context.tr('Catering Service', 'கேட்டரிங் சேவை'),
      categoryLabel: event.eventCategoryName ?? event.city,
      slotsLabel: context.tr(
        '${event.remainingVacancies} left',
        '${event.remainingVacancies} காலி',
      ),
      dateLabel:
          '${DateFormatter.formatDate(event.eventDate)} (${DateFormatter.computeDurationLabel(event.startTime, event.endTime)})',
      locationLabel: '${event.venueName}, ${event.city}',
      salaryAmount: event.salaryAmount,
      salaryBasis: event.salaryBasis,
      salaryLabelOverride: event.salarySummary(context.l10n.salaryBasis(event.salaryBasis)),
      roleTags: event.roleRequirements
          .map(
            (r) =>
                '${context.l10n.category(r.categoryName)}: ${r.workersNeeded} • ₹${r.salaryAmount.toStringAsFixed(0)}',
          )
          .toList(),
      distanceKm: event.distanceKm,
      foodAvailable: event.foodAvailable,
      uniformAvailable: event.uniformAvailable,
      onTap: onTap,
    );
  }
}
