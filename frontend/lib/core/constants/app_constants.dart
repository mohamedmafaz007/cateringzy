import 'package:flutter/material.dart';

class AppColors {
  AppColors._();

  // Brand Palette (Cateringzy green + warm gold + editorial surfaces)
  static const Color primaryGreen = Color(0xFF0E6245);
  static const Color primaryGreenDark = Color(0xFF073D2B);
  static const Color primaryGreenLight = Color(0xFFE6F4EE);
  static const Color accentGold = Color(0xFFF6B926);
  static const Color accentGoldLight = Color(0xFFFEF5DC);

  // Official Splash Screen Colors
  static const Color splashEmeraldDeep = Color(0xFF004D24);
  static const Color splashEmeraldDark = Color(0xFF003B1C);
  static const Color splashGoldenOrange = Color(0xFFF5A900);
  static const Color splashWarmCream = Color(0xFFFFFDF2);

  // Editorial Banner & Pastel Card Surfaces
  static const Color darkSpotlight = Color(0xFF0F1916);
  static const Color emeraldFeature = Color(0xFF085B47);
  static const Color indigoHero = Color(0xFF281D6B);
  static const Color tealAccent = Color(0xFF14A88B);
  static const Color cardPeach = Color(0xFFFFEFE6);
  static const Color cardSky = Color(0xFFE8F3FF);
  static const Color cardMint = Color(0xFFE8F6EF);
  static const Color cardAmber = Color(0xFFFFF6DE);

  // Neutral Surfaces & Text
  static const Color white = Color(0xFFFFFFFF);
  static const Color background = Color(0xFFF6F8F7);
  static const Color surfaceVariant = Color(0xFFEFF3F1);
  static const Color border = Color(0xFFE2E8E4);
  static const Color textDark = Color(0xFF141B18);
  static const Color textMuted = Color(0xFF5D6B65);
  static const Color textLight = Color(0xFF8C9B94);

  // Semantic Status Colors
  static const Color success = Color(0xFF16A34A);
  static const Color successLight = Color(0xFFDCFCE7);
  static const Color warning = Color(0xFFD97706);
  static const Color warningLight = Color(0xFFFEF3C7);
  static const Color error = Color(0xFFDC2626);
  static const Color errorLight = Color(0xFFFEE2E2);
  static const Color info = Color(0xFF0284C7);
  static const Color infoLight = Color(0xFFE0F2FE);
}

class AppSpacing {
  AppSpacing._();

  static const double xs = 4;
  static const double sm = 8;
  static const double md = 16;
  static const double lg = 24;
  static const double xl = 32;
}

class AppImages {
  AppImages._();

  static const String logo = 'assets/images/cateringzy_logo.png';
  static const String heroChefBanner = 'assets/images/hero_chef_banner.jpg';
  static const String heroTeamSpotlight = 'assets/images/hero_team_spotlight.jpg';
  static const String heroWeddingBanquet = 'assets/images/hero_wedding_banquet.jpg';
  static const String heroCorporateGala = 'assets/images/hero_corporate_gala.jpg';
  static const String eventLiveCounter = 'assets/images/event_live_counter.jpg';
  static const String cardApplicants = 'assets/images/card_applicants.jpg';
  static const String cardAttendance = 'assets/images/card_attendance.jpg';
  static const String cardWorkerShifts = 'assets/images/card_worker_shifts.jpg';

  static String forEventCategory(String? categoryOrTitle) {
    final text = (categoryOrTitle ?? '').toLowerCase();
    if (text.contains('corporate') || text.contains('summit') || text.contains('tech')) {
      return heroCorporateGala;
    }
    if (text.contains('sangeet') ||
        text.contains('live') ||
        text.contains('birthday') ||
        text.contains('party') ||
        text.contains('brunch') ||
        text.contains('outdoor')) {
      return eventLiveCounter;
    }
    return heroWeddingBanquet;
  }
}

class AppConstants {
  AppConstants._();

  static const String appName = 'Cateringzy';
  static const String tagline = 'Connect • Hire • Serve';
  static const String logoAsset = AppImages.logo;

  static const List<String> commonCities = [
    'Bengaluru',
    'Mumbai',
    'Delhi',
    'Hyderabad',
    'Chennai',
    'Pune',
    'Kolkata',
    'Jaipur',
    'Kochi',
    'Ahmedabad',
  ];

  static const List<String> commonLanguages = [
    'English',
    'Hindi',
    'Kannada',
    'Tamil',
    'Telugu',
    'Malayalam',
    'Marathi',
    'Bengali',
    'Gujarati',
    'Punjabi',
  ];
}
