import 'package:cateringzy/core/network/token_storage.dart';
import 'package:cateringzy/core/routing/app_router.dart';
import 'package:cateringzy/core/theme/app_theme.dart';
import 'package:cateringzy/data/models/event_models.dart';
import 'package:cateringzy/data/models/user_models.dart';
import 'package:cateringzy/data/repositories/auth_repository.dart';
import 'package:cateringzy/data/repositories/owner_repository.dart';
import 'package:cateringzy/data/repositories/worker_repository.dart';
import 'package:cateringzy/features/shared/splash_screen.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets(
      'SplashScreen renders cleanly on small 320x568 phone & 800x1280 tablet without overflow',
      (tester) async {
    for (final size in [const Size(320, 568), const Size(800, 1280)]) {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1.0;

      final fakeRepo = _ConfigurableFakeAuthRepo(
        result: const SessionRestoreResult(status: SessionRestoreStatus.unauthenticated),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(fakeRepo),
          ],
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: const SplashScreen(),
          ),
        ),
      );

      await tester.pump(const Duration(milliseconds: 900));
      expect(find.byType(Image), findsOneWidget);
      expect(find.text('Cateringzy'), findsOneWidget);
      expect(find.text('Connect • Hire • Serve'), findsOneWidget);
      expect(find.text('Connecting Opportunities...'), findsOneWidget);

      await tester.pump(const Duration(milliseconds: 900));
    }
    tester.view.resetPhysicalSize();
  });

  testWidgets('SplashScreen navigates logged-out users to WelcomeRoleScreen',
      (tester) async {
    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(status: SessionRestoreStatus.unauthenticated),
    );

    await tester.pumpWidget(_buildRoutedApp(authRepo: fakeRepo));
    await tester.pump(const Duration(milliseconds: 2200));
    await tester.pumpAndSettle();

    expect(find.text('Welcome to Cateringzy'), findsOneWidget);
  });

  testWidgets('SplashScreen routes verified OWNER to OwnerDashboardScreen',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(
        status: SessionRestoreStatus.authenticated,
        previousRole: 'OWNER',
        user: UserModel(
          id: 'u-o1',
          role: 'OWNER',
          mobileNumber: '+919876543210',
          isMobileVerified: true,
          status: 'ACTIVE',
        ),
      ),
    );

    await tester.pumpWidget(_buildRoutedApp(authRepo: fakeRepo));
    await tester.pump(const Duration(milliseconds: 2200));
    await tester.pumpAndSettle();

    expect(find.text('Published Events'), findsOneWidget);
  });

  testWidgets('SplashScreen routes verified WORKER to WorkerDashboardScreen',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(
        status: SessionRestoreStatus.authenticated,
        previousRole: 'WORKER',
        user: UserModel(
          id: 'u-w1',
          role: 'WORKER',
          mobileNumber: '+919811122234',
          isMobileVerified: true,
          status: 'ACTIVE',
        ),
      ),
    );

    await tester.pumpWidget(_buildRoutedApp(authRepo: fakeRepo));
    await tester.pump(const Duration(milliseconds: 2200));
    await tester.pumpAndSettle();

    expect(find.text('Hello, Priya Nair'), findsOneWidget);
  });

  testWidgets('SplashScreen routes unverified user to OtpVerificationScreen',
      (tester) async {
    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(
        status: SessionRestoreStatus.authenticated,
        previousRole: 'OWNER',
        user: UserModel(
          id: 'u-o2',
          role: 'OWNER',
          mobileNumber: '+919876543219',
          isMobileVerified: false,
          status: 'ACTIVE',
        ),
      ),
    );

    await tester.pumpWidget(_buildRoutedApp(authRepo: fakeRepo));
    await tester.pump(const Duration(milliseconds: 2200));
    await tester.pumpAndSettle();

    expect(find.text('Mobile Verification Required'), findsOneWidget);
    expect(find.text('Send Verification OTP'), findsOneWidget);
  });

  testWidgets('SplashScreen routes expired session to LoginScreen with notice',
      (tester) async {
    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(
        status: SessionRestoreStatus.sessionExpired,
        previousRole: 'OWNER',
        errorMessage: 'Session expired. Please sign in again.',
      ),
    );

    await tester.pumpWidget(_buildRoutedApp(authRepo: fakeRepo));
    await tester.pump(const Duration(milliseconds: 2200));
    await tester.pumpAndSettle();

    expect(find.text('Owner Sign In'), findsOneWidget);
    expect(
      find.text('Your session has expired. Please sign in again to continue.'),
      findsOneWidget,
    );
  });

  testWidgets(
      'SplashScreen shows Retry UI on initialization failure and recovers on retry',
      (tester) async {
    final fakeRepo = _ConfigurableFakeAuthRepo(
      result: const SessionRestoreResult(
        status: SessionRestoreStatus.networkError,
        errorMessage: 'Unable to reach Cateringzy server.',
      ),
    );

    await tester.pumpWidget(
      MediaQuery(
        data: const MediaQueryData(disableAnimations: true),
        child: _buildRoutedApp(authRepo: fakeRepo),
      ),
    );
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();

    expect(find.text('Unable to reach Cateringzy server.'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);

    // Next attempt succeeds -> navigates cleanly to Welcome
    fakeRepo.nextResult = const SessionRestoreResult(
      status: SessionRestoreStatus.unauthenticated,
    );
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('Welcome to Cateringzy'), findsOneWidget);
  });
}

Widget _buildRoutedApp({required AuthRepository authRepo}) {
  return ProviderScope(
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      ownerRepositoryProvider.overrideWithValue(_StubOwnerRepo()),
      workerRepositoryProvider.overrideWithValue(_StubWorkerRepo()),
    ],
    child: Consumer(
      builder: (_, ref, __) {
        final router = ref.watch(appRouterProvider);
        return MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: router,
        );
      },
    ),
  );
}

class _ConfigurableFakeAuthRepo extends AuthRepository {
  SessionRestoreResult nextResult;
  _ConfigurableFakeAuthRepo({required SessionRestoreResult result})
      : nextResult = result,
        super(dio: Dio(), tokenStorage: TokenStorage());

  @override
  Future<SessionRestoreResult> restoreSessionDetailed() async => nextResult;
}

class _StubOwnerRepo extends OwnerRepository {
  _StubOwnerRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'owner': {'fullName': 'Rajesh', 'businessName': 'Royal Spice'},
        'metrics': {'totalPublishedEvents': 4},
        'unreadNotifications': 0,
        'upcomingEvents': [],
      };
}

class _StubWorkerRepo extends WorkerRepository {
  _StubWorkerRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'worker': {'fullName': 'Priya Nair', 'currentLocation': 'Indiranagar'},
        'summary': {'pendingApplications': 1, 'upcomingAcceptedEvents': 0, 'completedWork': 2},
        'recommendedJobs': [],
        'latestJobs': [],
        'upcomingAcceptedEvents': [],
      };

  @override
  Future<List<EventModel>> discoverEvents(Map<String, dynamic> filters) async => [];
}
