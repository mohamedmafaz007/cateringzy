import 'package:cateringzy/core/l10n/app_l10n.dart';
import 'package:cateringzy/core/l10n/locale_provider.dart';
import 'package:cateringzy/core/network/token_storage.dart';
import 'package:cateringzy/core/theme/app_theme.dart';
import 'package:cateringzy/data/models/event_models.dart';
import 'package:cateringzy/data/repositories/owner_repository.dart';
import 'package:cateringzy/data/repositories/worker_repository.dart';
import 'package:cateringzy/features/authentication/screens/welcome_role_screen.dart';
import 'package:cateringzy/features/owner/dashboard/owner_dashboard_screen.dart';
import 'package:cateringzy/features/worker/dashboard/worker_dashboard_screen.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets(
      'WelcomeRoleScreen shows first-launch English/Tamil prompt and switches all wording to Tamil',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final memStorage = _MemoryTokenStorage();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          localeProvider.overrideWith(
            (_) => LocaleNotifier(
              memStorage,
              initialState: const LocaleState(
                locale: Locale('en'),
                shouldShowLanguagePrompt: true,
                initialized: true,
              ),
            ),
          ),
        ],
        child: Consumer(
          builder: (_, ref, __) {
            final lState = ref.watch(localeProvider);
            return MaterialApp(
              locale: lState.locale,
              supportedLocales: AppL10n.supportedLocales,
              localizationsDelegates: const [
                AppL10n.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              theme: AppTheme.themeFor(lState.locale),
              home: const WelcomeRoleScreen(),
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Choose Your Language'), findsOneWidget);
    expect(find.text('Continue with English'), findsOneWidget);
    expect(find.text('தமிழில் தொடரவும் (Tamil)'), findsOneWidget);

    await tester.tap(find.text('தமிழில் தொடரவும் (Tamil)'));
    await tester.pumpAndSettle();

    expect(await memStorage.getSavedLocale(), 'ta');
    expect(find.text('கேட்டரிங்ஜிக்கு வரவேற்கிறோம்'), findsOneWidget);
    expect(find.text('கேட்டரிங் சேவை உரிமையாளர்'), findsOneWidget);
    expect(find.text('கேட்டரிங் பணியாளர்'), findsOneWidget);
  });

  testWidgets(
      'OwnerDashboardScreen switches seamlessly between English and Tamil via pill toggle',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final memStorage = _MemoryTokenStorage();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          localeProvider.overrideWith(
            (_) => LocaleNotifier(
              memStorage,
              initialState: const LocaleState(
                locale: Locale('en'),
                shouldShowLanguagePrompt: false,
                initialized: true,
              ),
            ),
          ),
          ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepo()),
        ],
        child: Consumer(
          builder: (_, ref, __) {
            final lState = ref.watch(localeProvider);
            return MaterialApp(
              locale: lState.locale,
              supportedLocales: AppL10n.supportedLocales,
              localizationsDelegates: const [
                AppL10n.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              theme: AppTheme.themeFor(lState.locale),
              home: const OwnerDashboardScreen(),
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Business Overview'), findsOneWidget);
    expect(find.text('Published Events'), findsOneWidget);

    await tester.tap(find.text('தமிழ்'));
    await tester.pumpAndSettle();

    expect(find.text('வணிகச் சுருக்கம்'), findsOneWidget);
    expect(find.text('வெளியிட்ட நிகழ்வுகள்'), findsOneWidget);
    expect(await memStorage.getSavedLocale(), 'ta');
  });

  testWidgets(
      'WorkerDashboardScreen renders Tamil UI cleanly without overflow on 360x740 phone',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final memStorage = _MemoryTokenStorage();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          localeProvider.overrideWith(
            (_) => LocaleNotifier(
              memStorage,
              initialState: const LocaleState(
                locale: Locale('ta'),
                shouldShowLanguagePrompt: false,
                initialized: true,
              ),
            ),
          ),
          workerRepositoryProvider.overrideWithValue(_FakeWorkerRepo()),
        ],
        child: Consumer(
          builder: (_, ref, __) {
            final lState = ref.watch(localeProvider);
            return MaterialApp(
              locale: lState.locale,
              supportedLocales: AppL10n.supportedLocales,
              localizationsDelegates: const [
                AppL10n.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              theme: AppTheme.themeFor(lState.locale),
              home: const WorkerDashboardScreen(),
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('வணக்கம், அருண் குமார்'), findsOneWidget);
    expect(find.text('நிலுவை விண்ணப்பம்'), findsOneWidget);
    expect(find.text('உறுதியான பணிகள்'), findsOneWidget);
  });
}

class _MemoryTokenStorage extends TokenStorage {
  String? _locale;

  @override
  Future<String?> getSavedLocale() async => _locale;

  @override
  Future<void> saveLocale(String languageCode) async {
    _locale = languageCode;
  }
}

class _FakeOwnerRepo extends OwnerRepository {
  _FakeOwnerRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'owner': {'fullName': 'Rajesh', 'businessName': 'Royal Spice'},
        'metrics': {
          'totalPublishedEvents': 8,
          'upcomingEvents': 2,
          'activeEvents': 1,
          'totalApplications': 20,
          'pendingApplications': 4,
          'confirmedWorkers': 10,
          'remainingVacancies': 3,
          'completedEvents': 5,
        },
        'unreadNotifications': 1,
        'upcomingEvents': [],
      };
}

class _FakeWorkerRepo extends WorkerRepository {
  _FakeWorkerRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'worker': {
          'fullName': 'அருண் குமார்',
          'currentLocation': 'அடையாறு, சென்னை',
        },
        'summary': {
          'pendingApplications': 2,
          'upcomingAcceptedEvents': 1,
          'completedWork': 4,
          'unreadNotifications': 1,
        },
        'recommendedJobs': [],
        'latestJobs': [],
        'upcomingAcceptedEvents': [],
      };

  @override
  Future<List<EventModel>> discoverEvents(Map<String, dynamic> filters) async => [];
}

