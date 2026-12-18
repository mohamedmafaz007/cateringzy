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
import '../../../data/repositories/owner_repository.dart';

final ownerDashboardProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  return ref.watch(ownerRepositoryProvider).getDashboard();
});

class OwnerDashboardScreen extends ConsumerWidget {
  const OwnerDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dashAsync = ref.watch(ownerDashboardProvider);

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
                      (d['owner'] as Map?)?['businessName']?.toString() ??
                          context.tr('Owner Portal', 'உரிமையாளர் பகுதி'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.primaryGreen,
                      ),
                    ),
                    orElse: () => Text(
                      context.tr('Owner Portal', 'உரிமையாளர் பகுதி'),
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
              final unread = JsonParser.toInt(d['unreadNotifications']);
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
          onRefresh: () async => ref.invalidate(ownerDashboardProvider),
          child: dashAsync.when(
            loading: () => const SkeletonListView(itemCount: 4),
            error: (err, _) => RefreshableStateContainer(
              child: ErrorStateView(
                message: err.toString(),
                onRetry: () => ref.invalidate(ownerDashboardProvider),
              ),
            ),
            data: (data) {
              final owner = Map<String, dynamic>.from(data['owner'] as Map);
              final metrics = Map<String, dynamic>.from(data['metrics'] as Map);
              final upcoming = (data['upcomingEvents'] as List<dynamic>? ?? []);
              final pendingApps = JsonParser.toInt(metrics['pendingApplications']);
              final openSlots = metrics['remainingVacancies'] ?? 0;
              final confirmedWorkers = metrics['confirmedWorkers'] ?? 0;
              final firstEventId = upcoming.isNotEmpty
                  ? (upcoming.first as Map)['id']?.toString()
                  : null;

              return ListView(
                padding: const EdgeInsets.fromLTRB(0, 14, 0, 32),
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          owner['businessName']?.toString() ??
                              context.tr('Catering Service', 'கேட்டரிங் சேவை'),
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
                            'Welcome back, ${owner['fullName'] ?? 'Owner'} • $openSlots open slots across active events',
                            'நல்வரவு, ${owner['fullName'] ?? 'உரிமையாளர்'} • $openSlots காலி இடங்கள் உள்ளன',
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
                        tag: context.tr('Catering Staff', 'கேட்டரிங் பணியாளர்கள்'),
                        title: context.tr(
                          'Book reliable\nserving teams',
                          'நம்பகமான\nபரிமாறும் குழுவை பெறுங்கள்',
                        ),
                        subtitle: context.tr(
                          'Verified captains, buffet servers & live chefs.',
                          'அனுபவமிக்க கேப்டன்கள், பரிமாறுபவர்கள் & சமையல்காரர்கள்.',
                        ),
                        ctaLabel: context.tr('Host event', 'நிகழ்வை நடத்து'),
                        imageAsset: AppImages.heroChefBanner,
                        fallbackColor: AppColors.indigoHero,
                        ctaBackground: AppColors.accentGold,
                        ctaForeground: AppColors.textDark,
                        onTap: () => context.push('/owner/events/create'),
                      ),
                      HeroSlideData(
                        tag: context.tr('Corporate & Galas', 'விழாக்கள் & மாநாடுகள்'),
                        title: context.tr(
                          'Scale staffing\nfor big events',
                          'பெரிய நிகழ்வுகளுக்கு\nபணியாளர்களை நிர்வகிக்க',
                        ),
                        subtitle: context.tr(
                          'Track vacancies, attendance & shift confirmations.',
                          'காலி இடங்கள், வருகை மற்றும் பணியாளர்களை கண்காணிக்கவும்.',
                        ),
                        ctaLabel: context.tr('View events', 'நிகழ்வுகளைப் பார்'),
                        imageAsset: AppImages.heroCorporateGala,
                        fallbackColor: const Color(0xFF0A4E6E),
                        ctaBackground: AppColors.white,
                        ctaForeground: AppColors.textDark,
                        onTap: () => context.go('/owner/events'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // 2. Dark Spotlight Banner
                        DarkSpotlightBanner(
                          title: context.tr(
                            'Captains, buffet servers,\nlive chefs & more',
                            'கேப்டன்கள், பஃபே பரிமாறுபவர்கள்,\nசமையல்காரர்கள் & பலர்',
                          ),
                          ctaLabel: context.tr('Manage events', 'நிகழ்வுகளை நிர்வகி'),
                          imageAsset: AppImages.heroTeamSpotlight,
                          onTap: () => context.go('/owner/events'),
                        ),
                        const SizedBox(height: 14),
                        // 3. 2-Column Pastel Visual Action Cards
                        IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(
                                child: PastelActionCard(
                                  backgroundColor: AppColors.cardPeach,
                                  imageAsset: AppImages.cardApplicants,
                                  title: context.tr('Review applicants', 'விண்ணப்பங்களைப் பார்'),
                                  subtitle: context.tr(
                                    'Accept & confirm event staff',
                                    'பணியாளர்களைத் தேர்வுசெய்து உறுதிப்படுத்து',
                                  ),
                                  badgeText: pendingApps > 0
                                      ? context.tr(
                                          '$pendingApps pending',
                                          '$pendingApps நிலுவை',
                                        )
                                      : null,
                                  badgeColor: AppColors.error,
                                  onTap: () {
                                    if (firstEventId != null) {
                                      context.push('/owner/events/$firstEventId/applications');
                                    } else {
                                      context.go('/owner/events');
                                    }
                                  },
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: PastelActionCard(
                                  backgroundColor: AppColors.cardSky,
                                  imageAsset: AppImages.cardAttendance,
                                  title: context.tr('Event attendance', 'நிகழ்வு வருகை'),
                                  subtitle: context.tr(
                                    'Mark present & complete',
                                    'வருகை பதிவுசெய்து நிகழ்வை முடி',
                                  ),
                                  badgeText: context.tr(
                                    '$confirmedWorkers confirmed',
                                    '$confirmedWorkers உறுதி',
                                  ),
                                  badgeColor: AppColors.primaryGreen,
                                  onTap: () {
                                    if (firstEventId != null) {
                                      context.push('/owner/events/$firstEventId/attendance');
                                    } else {
                                      context.go('/owner/events');
                                    }
                                  },
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 22),
                        Text(
                          context.tr('Business Overview', 'வணிகச் சுருக்கம்'),
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textDark,
                          ),
                        ),
                        const SizedBox(height: 10),
                        GridView.count(
                          crossAxisCount: 2,
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          crossAxisSpacing: 12,
                          mainAxisSpacing: 12,
                          childAspectRatio: 1.42,
                          children: [
                            _MetricCard(
                              label: context.tr('Published Events', 'வெளியிட்ட நிகழ்வுகள்'),
                              value: '${metrics['totalPublishedEvents'] ?? 0}',
                              icon: Icons.campaign_rounded,
                              color: AppColors.primaryGreen,
                            ),
                            _MetricCard(
                              label: context.tr('Upcoming Events', 'வரவிருக்கும் நிகழ்வுகள்'),
                              value: '${metrics['upcomingEvents'] ?? 0}',
                              icon: Icons.event_available_rounded,
                              color: AppColors.info,
                            ),
                            _MetricCard(
                              label: context.tr('Active Events', 'நடப்பில் உள்ளவை'),
                              value: '${metrics['activeEvents'] ?? 0}',
                              icon: Icons.bolt_rounded,
                              color: AppColors.warning,
                            ),
                            _MetricCard(
                              label: context.tr('Total Applications', 'மொத்த விண்ணப்பங்கள்'),
                              value: '${metrics['totalApplications'] ?? 0}',
                              icon: Icons.people_alt_rounded,
                              color: AppColors.primaryGreenDark,
                            ),
                            _MetricCard(
                              label: context.tr('Confirmed Workers', 'உறுதியான பணியாளர்கள்'),
                              value: '${metrics['confirmedWorkers'] ?? 0}',
                              icon: Icons.verified_user_rounded,
                              color: AppColors.success,
                            ),
                            _MetricCard(
                              label: context.tr('Completed Events', 'முடிந்த நிகழ்வுகள்'),
                              value: '${metrics['completedEvents'] ?? 0}',
                              icon: Icons.task_alt_rounded,
                              color: AppColors.textMuted,
                            ),
                          ],
                        ),
                        const SizedBox(height: 22),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                context.tr('Upcoming Events', 'வரவிருக்கும் நிகழ்வுகள்'),
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                  color: AppColors.textDark,
                                ),
                              ),
                            ),
                            TextButton(
                              onPressed: () => context.go('/owner/events'),
                              child: Text(context.tr('View All', 'அனைத்தையும் பார்')),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (upcoming.isEmpty)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(20),
                              child: Column(
                                children: [
                                  const Icon(Icons.event_note_rounded,
                                      size: 36, color: AppColors.primaryGreen),
                                  const SizedBox(height: 8),
                                  Text(
                                    context.tr(
                                      'No upcoming events yet',
                                      'வரவிருக்கும் நிகழ்வுகள் இல்லை',
                                    ),
                                    style: const TextStyle(fontWeight: FontWeight.w700),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    context.tr(
                                      'Publish your first catering event to start receiving worker applications.',
                                      'பணியாளர் விண்ணப்பங்களைப் பெற முதல் நிகழ்வை வெளியிடுங்கள்.',
                                    ),
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                        fontSize: 13, color: AppColors.textMuted),
                                  ),
                                  const SizedBox(height: 12),
                                  ElevatedButton(
                                    onPressed: () =>
                                        context.push('/owner/events/create'),
                                    child: Text(
                                      context.tr('Create Event', 'நிகழ்வை உருவாக்கு'),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          )
                        else
                          ...upcoming.map((raw) {
                            final ev = Map<String, dynamic>.from(raw as Map);
                            final req = JsonParser.toInt(ev['workersRequired']);
                            final conf = JsonParser.toInt(ev['confirmedWorkersCount']);
                            final rem = (req - conf).clamp(0, req);
                            final eventDate =
                                DateTime.tryParse(ev['eventDate'].toString()) ??
                                    DateTime.now();
                            final salary = JsonParser.toDouble(ev['salaryAmount']);

                            return Padding(
                              padding: const EdgeInsets.only(bottom: 14),
                              child: EventPhotoCard(
                                title: ev['title']?.toString() ?? '',
                                subtitle: owner['businessName']?.toString(),
                                statusBadge: ev['status']?.toString() ?? '',
                                categoryLabel: ev['city']?.toString() ??
                                    context.tr('Event', 'நிகழ்வு'),
                                dateLabel:
                                    '${DateFormatter.formatDate(eventDate)} • ${DateFormatter.formatTime12h(ev['startTime']?.toString() ?? '')}',
                                locationLabel:
                                    '${ev['city'] ?? ''} • ${DateFormatter.formatTimeRange12h(ev['startTime']?.toString() ?? '', ev['endTime']?.toString() ?? '')}',
                                salaryAmount: salary,
                                salaryBasis: ev['salaryBasis']?.toString() ?? 'PER_SHIFT',
                                onTap: () => context
                                    .push('/owner/events/${ev['id']}/applications'),
                                footer: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            context.tr(
                                              'Staffed: $conf / $req workers',
                                              'நியமனம்: $conf / $req பணியாளர்கள்',
                                            ),
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w700,
                                              color: AppColors.primaryGreen,
                                              fontSize: 13,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Flexible(
                                          child: Text(
                                            context.tr(
                                              '$rem vacancies left',
                                              '$rem இடங்கள் காலி',
                                            ),
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 12.5,
                                              color: AppColors.textMuted,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    LinearProgressIndicator(
                                      value: req > 0 ? (conf / req).clamp(0.0, 1.0) : 0,
                                      backgroundColor: AppColors.surfaceVariant,
                                      color: AppColors.primaryGreen,
                                      minHeight: 6,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }),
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

class _MetricCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  const _MetricCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Container(
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(icon, color: color, size: 18),
                ),
                Text(
                  value,
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: color,
                  ),
                ),
              ],
            ),
            Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12.2,
                height: 1.25,
                fontWeight: FontWeight.w600,
                color: AppColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
