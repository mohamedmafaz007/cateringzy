import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../core/widgets/cateringzy_logo.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/promo_cards.dart';

class WelcomeRoleScreen extends ConsumerStatefulWidget {
  const WelcomeRoleScreen({super.key});

  @override
  ConsumerState<WelcomeRoleScreen> createState() => _WelcomeRoleScreenState();
}

class _WelcomeRoleScreenState extends ConsumerState<WelcomeRoleScreen> {
  bool _promptShown = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _maybeShowLanguagePrompt();
    });
  }

  void _maybeShowLanguagePrompt() {
    if (_promptShown || !mounted) return;
    final localeState = ref.read(localeProvider);
    if (localeState.initialized && localeState.shouldShowLanguagePrompt) {
      _promptShown = true;
      showLanguageContinuationDialog(context, ref);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<LocaleState>(localeProvider, (_, next) {
      if (next.initialized && next.shouldShowLanguagePrompt) {
        _maybeShowLanguagePrompt();
      }
    });

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: [
                    const CateringzyLogo(size: 50, showShadow: true),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            context.tr(
                              'Welcome to Cateringzy',
                              'கேட்டரிங்ஜிக்கு வரவேற்கிறோம்',
                            ),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: AppColors.textDark,
                              letterSpacing: -0.4,
                            ),
                          ),
                          Text(
                            context.tr(
                              AppConstants.tagline,
                              'இணை • பணியமர்த்து • பரிமாறு',
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: AppColors.primaryGreen,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 6),
                    const LanguageSwitcherPill(),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16),
                child: LanguageContinueCard(compact: true),
              ),
              const SizedBox(height: 16),
              HeroBannerCarousel(
                slides: [
                  HeroSlideData(
                    tag: context.tr('Catering Owners', 'கேட்டரிங் உரிமையாளர்கள்'),
                    title: context.tr(
                      'Hire verified catering staff',
                      'நம்பகமான கேட்டரிங் பணியாளர்களை நியமிக்கவும்',
                    ),
                    subtitle: context.tr(
                      'Post weddings & banquets, confirm servers in minutes.',
                      'திருமணம் மற்றும் விருந்து நிகழ்வுகளை பதிவிட்டு பணியாளர்களை உறுதி செய்யுங்கள்.',
                    ),
                    ctaLabel: context.tr('Owner Sign In', 'உரிமையாளர் உள்நுழைவு'),
                    imageAsset: AppImages.heroChefBanner,
                    fallbackColor: AppColors.indigoHero,
                    ctaBackground: AppColors.accentGold,
                    ctaForeground: AppColors.textDark,
                    onTap: () => context.push('/login/OWNER'),
                  ),
                  HeroSlideData(
                    tag: context.tr('Catering Workers', 'கேட்டரிங் பணியாளர்கள்'),
                    title: context.tr(
                      'Find high-pay serving shifts',
                      'சிறந்த ஊதியத்துடன் பரிமாறும் பணிகளைக் காணுங்கள்',
                    ),
                    subtitle: context.tr(
                      'Browse nearby events, apply directly & earn with zero fees.',
                      'அருகிலுள்ள நிகழ்வுகளைப் பார்த்து நேரடியாக விண்ணப்பியுங்கள்.',
                    ),
                    ctaLabel: context.tr('Worker Sign In', 'பணியாளர் உள்நுழைவு'),
                    imageAsset: AppImages.heroWeddingBanquet,
                    fallbackColor: AppColors.emeraldFeature,
                    ctaBackground: AppColors.accentGold,
                    ctaForeground: AppColors.textDark,
                    onTap: () => context.push('/login/WORKER'),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      context.tr('Choose Your Portal', 'உங்கள் பகுதியைத் தேர்ந்தெடுக்கவும்'),
                      style: const TextStyle(
                        fontSize: 17.5,
                        fontWeight: FontWeight.w800,
                        color: AppColors.textDark,
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      context.tr(
                        'Select whether you hire hospitality staff or work catering events.',
                        'பணியாளர்களை நியமிக்கிறீர்களா அல்லது கேட்டரிங் பணியில் சேர விரும்புகிறீர்களா என்பதைத் தேர்ந்தெடுக்கவும்.',
                      ),
                      style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
                    ),
                    const SizedBox(height: 14),
                    _RolePortalCard(
                      imageAsset: AppImages.cardApplicants,
                      backgroundColor: AppColors.cardPeach,
                      badge: context.tr('Hire Catering Staff', 'பணியாளர்களை நியமிக்க'),
                      badgeColor: AppColors.primaryGreen,
                      title: context.tr(
                        'Catering Service Owner',
                        'கேட்டரிங் சேவை உரிமையாளர்',
                      ),
                      subtitle: context.tr(
                        'Publish events, review worker applications, confirm staff & track event attendance.',
                        'நிகழ்வுகளை வெளியிடுங்கள், விண்ணப்பங்களைப் பாருங்கள், பணியாளர்களை உறுதிசெய்து வருகையை நிர்வகியுங்கள்.',
                      ),
                      signInLabel: context.tr('Sign In', 'உள்நுழைக'),
                      registerLabel: context.tr('Register', 'பதிவு செய்க'),
                      onLogin: () => context.push('/login/OWNER'),
                      onRegister: () => context.push('/register/owner'),
                    ),
                    const SizedBox(height: 16),
                    _RolePortalCard(
                      imageAsset: AppImages.cardWorkerShifts,
                      backgroundColor: AppColors.cardMint,
                      badge: context.tr('Find Serving Work', 'பணி வாய்ப்புகள்'),
                      badgeColor: AppColors.darkSpotlight,
                      title: context.tr('Catering Worker', 'கேட்டரிங் பணியாளர்'),
                      subtitle: context.tr(
                        'Discover nearby wedding & corporate shifts, apply in one tap & manage confirmed jobs.',
                        'அருகிலுள்ள திருமண மற்றும் நிறுவன நிகழ்வுகளைக் கண்டு ஒரே தட்டில் விண்ணப்பியுங்கள்.',
                      ),
                      signInLabel: context.tr('Sign In', 'உள்நுழைக'),
                      registerLabel: context.tr('Register', 'பதிவு செய்க'),
                      onLogin: () => context.push('/login/WORKER'),
                      onRegister: () => context.push('/register/worker'),
                    ),
                    const SizedBox(height: 20),
                    Center(
                      child: Text(
                        context.tr(
                          'Zero platform fees • Direct owner-worker coordination',
                          'தளக் கட்டணம் இல்லை • நேரடி உரிமையாளர்-பணியாளர் தொடர்பு',
                        ),
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textLight,
                          fontWeight: FontWeight.w600,
                        ),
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
  }
}

class _RolePortalCard extends StatelessWidget {
  final String imageAsset;
  final Color backgroundColor;
  final String badge;
  final Color badgeColor;
  final String title;
  final String subtitle;
  final String signInLabel;
  final String registerLabel;
  final VoidCallback onLogin;
  final VoidCallback onRegister;

  const _RolePortalCard({
    required this.imageAsset,
    required this.backgroundColor,
    required this.badge,
    required this.badgeColor,
    required this.title,
    required this.subtitle,
    required this.signInLabel,
    required this.registerLabel,
    required this.onLogin,
    required this.onRegister,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.border, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 76,
                height: 76,
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: backgroundColor,
                  borderRadius: BorderRadius.circular(18),
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: Image.asset(
                    imageAsset,
                    fit: BoxFit.cover,
                    alignment: Alignment.topCenter,
                  ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: badgeColor.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        badge,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: badgeColor,
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: AppColors.textDark,
                        letterSpacing: -0.2,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        fontSize: 12.8,
                        color: AppColors.textMuted,
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  onPressed: onLogin,
                  style: ElevatedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                  ),
                  child: Text(
                    signInLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton(
                  onPressed: onRegister,
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 44),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
                  ),
                  child: Text(
                    registerLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
