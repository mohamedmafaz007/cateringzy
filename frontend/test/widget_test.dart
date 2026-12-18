import 'package:cateringzy/core/l10n/app_l10n.dart';
import 'package:cateringzy/core/theme/app_theme.dart';
import 'package:cateringzy/core/utils/location_helper.dart';
import 'package:cateringzy/core/widgets/confirm_dialog.dart';
import 'package:cateringzy/core/widgets/state_views.dart';
import 'package:cateringzy/core/widgets/status_badge.dart';
import 'package:cateringzy/data/models/event_models.dart';
import 'package:cateringzy/data/models/user_models.dart';
import 'package:cateringzy/core/network/token_storage.dart';
import 'package:cateringzy/data/repositories/auth_repository.dart';
import 'package:cateringzy/data/repositories/owner_repository.dart';
import 'package:cateringzy/data/repositories/shared_repository.dart';
import 'package:cateringzy/data/repositories/worker_repository.dart';
import 'package:cateringzy/features/authentication/providers/auth_provider.dart';
import 'package:cateringzy/features/authentication/screens/login_screen.dart';
import 'package:cateringzy/features/authentication/screens/owner_register_screen.dart';
import 'package:cateringzy/features/authentication/screens/welcome_role_screen.dart';
import 'package:cateringzy/features/authentication/screens/worker_register_screen.dart';
import 'package:cateringzy/features/authentication/widgets/mobile_verification_card.dart';
import 'package:cateringzy/features/notifications/notifications_screen.dart';
import 'package:cateringzy/features/owner/applications/event_applications_screen.dart';
import 'package:cateringzy/features/owner/attendance/event_attendance_screen.dart';
import 'package:cateringzy/features/owner/dashboard/owner_dashboard_screen.dart';
import 'package:cateringzy/features/owner/events/create_edit_event_screen.dart';
import 'package:cateringzy/features/worker/dashboard/worker_dashboard_screen.dart';
import 'package:cateringzy/features/worker/discover/worker_discover_screen.dart';
import 'package:cateringzy/features/worker/discover/worker_event_details_screen.dart';
import 'package:cateringzy/features/worker/my_work/worker_my_work_screen.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets('WelcomeRoleScreen renders without overflow on small 320x568 phone',
      (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final router = GoRouter(
      initialLocation: '/welcome',
      routes: [
        GoRoute(path: '/welcome', builder: (_, __) => const WelcomeRoleScreen()),
        GoRoute(
          path: '/login/:role',
          builder: (_, s) => LoginScreen(role: s.pathParameters['role'] ?? 'OWNER'),
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Welcome to Cateringzy'), findsOneWidget);
    expect(find.text('Catering Service Owner'), findsOneWidget);
    expect(find.text('Catering Worker'), findsOneWidget);
  });

  testWidgets('LoginScreen validates empty inputs and toggles password visibility',
      (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const LoginScreen(role: 'OWNER'),
        ),
      ),
    );

    await tester.tap(find.text('Sign In as Owner'));
    await tester.pumpAndSettle();

    expect(find.text('Mobile number is required'), findsOneWidget);
    expect(find.text('Password is required'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.visibility_off_outlined));
    await tester.pump();
    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
  });

  testWidgets('OwnerDashboardScreen renders live metrics and upcoming events on 390x844',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const OwnerDashboardScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Royal Spice Caterers'), findsNWidgets(3));
    expect(find.text('Published Events'), findsOneWidget);
    expect(find.text('12'), findsOneWidget);
    expect(find.text('Grand Wedding Gala'), findsOneWidget);
    expect(find.text('Staffed: 15 / 20 workers'), findsOneWidget);
  });

  testWidgets('WorkerDiscoverScreen renders job cards and filter chips on 360x740',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          workerRepositoryProvider.overrideWithValue(_FakeWorkerRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerDiscoverScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Discover Catering Jobs'), findsOneWidget);
    expect(find.text('Grand Wedding Gala'), findsOneWidget);
    expect(find.text('14 slots'), findsOneWidget);
    expect(find.text('2.4 km away'), findsOneWidget);
  });

  testWidgets('NotificationsScreen displays unread count and mark-all-read action',
      (tester) async {
    final fakeShared = _FakeSharedRepository();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
          sharedRepositoryProvider.overrideWithValue(fakeShared),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const NotificationsScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Notifications (1)'), findsOneWidget);
    expect(find.text('Application Accepted!'), findsOneWidget);
    expect(find.text('Mark All Read'), findsOneWidget);

    await tester.tap(find.text('Mark All Read'));
    await tester.pumpAndSettle();
    expect(fakeShared.markedAllRead, isTrue);
  });

  testWidgets('ConfirmDialog, StatusBadge, EmptyStateView, and ErrorStateView interact cleanly',
      (tester) async {
    var retried = false;
    bool? dialogResult;

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Builder(
          builder: (ctx) => Scaffold(
            body: Column(
              children: [
                const StatusBadge(status: 'ACCEPTED'),
                const StatusBadge(status: 'PENDING'),
                ElevatedButton(
                  onPressed: () async {
                    dialogResult = await showConfirmDialog(
                      ctx,
                      title: 'Confirm Action',
                      message: 'Proceed?',
                    );
                  },
                  child: const Text('Open Confirm'),
                ),
                Expanded(
                  child: EmptyStateView(
                    icon: Icons.work_outline,
                    title: 'No Jobs',
                    subtitle: 'Check back soon',
                    actionLabel: 'Refresh',
                    onAction: () {},
                  ),
                ),
                Expanded(
                  child: ErrorStateView(
                    message: 'Network error',
                    onRetry: () => retried = true,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    expect(find.text('ACCEPTED'), findsOneWidget);
    expect(find.text('PENDING'), findsOneWidget);
    expect(find.text('No Jobs'), findsOneWidget);

    await tester.tap(find.text('Retry'));
    expect(retried, isTrue);

    await tester.tap(find.text('Open Confirm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
    expect(dialogResult, isTrue);
  });

  testWidgets('WorkerRegisterScreen requires OTP verification above Create Worker Account',
      (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerRegisterScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;

    // Create Worker Account is initially disabled before OTP verification
    final createBtnFinder = find.widgetWithText(ElevatedButton, 'Create Worker Account');
    await tester.scrollUntilVisible(createBtnFinder, 300, scrollable: mainScroll);
    expect(tester.widget<ElevatedButton>(createBtnFinder).onPressed, isNull);
    expect(find.text('Send OTP'), findsOneWidget);

    // Enter mobile number and tap Send OTP
    await tester.scrollUntilVisible(
      find.widgetWithText(TextFormField, 'Mobile Number *'),
      -300,
      scrollable: mainScroll,
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Mobile Number *'),
      '+919811122233',
    );
    await tester.scrollUntilVisible(find.text('Send OTP'), 300, scrollable: mainScroll);
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();

    expect(find.text('Enter 6-Digit OTP *'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextFormField, 'Enter 6-Digit OTP *'), '123456');
    await tester.tap(find.text('Verify OTP'));
    await tester.pumpAndSettle();

    expect(find.text('Mobile Number Verified'), findsOneWidget);
    expect(tester.widget<ElevatedButton>(createBtnFinder).onPressed, isNotNull);
  });

  testWidgets('WorkerRegisterScreen Fetch GPS populates map area, city, and address',
      (tester) async {
    LocationHelper.debugOverrideFetcher = ({dio}) async => const LocationFetchResponse(
          status: LocationFetchStatus.success,
          location: LocationResult(
            9.9261,
            78.1487,
            area: 'Anna Nagar, 80 Feet Road',
            city: 'Madurai',
            state: 'Tamil Nadu',
            postalCode: '625020',
            fullAddress: '80 Feet Road, Anna Nagar, Madurai, Tamil Nadu, 625020',
            displayLocation: 'Anna Nagar, Madurai',
          ),
        );
    addTearDown(() => LocationHelper.debugOverrideFetcher = null);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerRegisterScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;
    final fetchGpsBtn = find.text('Fetch GPS');
    await tester.scrollUntilVisible(fetchGpsBtn, 300, scrollable: mainScroll);
    await tester.tap(fetchGpsBtn);
    await tester.pumpAndSettle();

    expect(find.text('GPS Fetched ✓'), findsOneWidget);
    expect(find.text('Anna Nagar, Madurai'), findsOneWidget);
    expect(find.text('Madurai'), findsOneWidget);
    expect(find.textContaining('80 Feet Road, Anna Nagar'), findsOneWidget);
  });

  testWidgets('WorkerDashboardScreen renders hero cards and listings without overflow on 360x740',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final fakeWorker = _FakeWorkerRepository();
    final router = GoRouter(
      initialLocation: '/worker/dashboard',
      routes: [
        GoRoute(
          path: '/worker/dashboard',
          builder: (_, __) => const WorkerDashboardScreen(),
        ),
        GoRoute(
          path: '/worker/my-work',
          builder: (_, state) => WorkerMyWorkScreen(
            initialTab: state.uri.queryParameters['tab'],
          ),
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          workerRepositoryProvider.overrideWithValue(fakeWorker),
        ],
        child: MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Hello, Arun Kumar'), findsOneWidget);
    expect(find.text('Bengaluru'), findsNWidgets(2));
    expect(find.textContaining('GPS ('), findsNothing);
    expect(find.text('Pending requests'), findsOneWidget);
    expect(find.text('Confirmed shifts'), findsOneWidget);

    await tester.tap(find.text('Confirmed shifts'));
    await tester.pumpAndSettle();
    expect(fakeWorker.lastMyWorkTab, 'ACCEPTED');
    expect(find.text('My Work'), findsOneWidget);
    expect(find.text('Call'), findsOneWidget);
    expect(find.text('WhatsApp'), findsOneWidget);
    expect(find.text('Cancel Shift'), findsOneWidget);

    await tester.tap(find.text('Cancel Shift'));
    await tester.pumpAndSettle();
    expect(find.text('Contact Catering Owner First'), findsOneWidget);
    expect(find.text('Call Owner (+919800011122)'), findsOneWidget);
    await tester.tap(find.text('Keep Shift'));
    await tester.pumpAndSettle();
  });

  testWidgets('Owner polished screens render without overflow in Tamil on 320x568 phone',
      (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    Widget wrapTamil(Widget home) => ProviderScope(
          overrides: [
            ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepository()),
            sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
          ],
          child: MaterialApp(
            locale: const Locale('ta'),
            supportedLocales: AppL10n.supportedLocales,
            localizationsDelegates: const [
              AppL10n.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            theme: AppTheme.themeFor(const Locale('ta')),
            home: home,
          ),
        );

    await tester.pumpWidget(wrapTamil(const OwnerDashboardScreen()));
    await tester.pumpAndSettle();
    expect(find.text('வணிகச் சுருக்கம்'), findsOneWidget);

    await tester.pumpWidget(wrapTamil(const CreateEditEventScreen()));
    await tester.pumpAndSettle();
    expect(find.text('நிகழ்வு விவரங்கள்'), findsOneWidget);
    expect(find.text('05:00'), findsOneWidget);
    expect(find.text('11:00'), findsOneWidget);
    expect(find.text('PM'), findsNWidgets(2));

    // Tapping/typing in unified Event Category / Name shows dropdown below
    await tester.enterText(find.byType(TextFormField).first, 'Wed');
    await tester.pumpAndSettle();
    expect(find.text('திருமண நிகழ்வு'), findsOneWidget);
    await tester.tap(find.text('திருமண நிகழ்வு'));
    await tester.pumpAndSettle();
    expect(find.text('திருமண நிகழ்வு'), findsOneWidget);

    await tester.pumpWidget(wrapTamil(const EventApplicationsScreen(eventId: 'ev-1')));
    await tester.pumpAndSettle();
    expect(find.text('Arun Kumar'), findsOneWidget);

    await tester.pumpWidget(wrapTamil(const EventAttendanceScreen(eventId: 'ev-1')));
    await tester.pumpAndSettle();
    expect(find.text('Arun Kumar'), findsOneWidget);
  });

  testWidgets('WorkerEventDetailsScreen aligns schedule, directions button, and 12h timing cleanly',
      (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          workerRepositoryProvider.overrideWithValue(_FakeWorkerRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerEventDetailsScreen(eventId: 'ev-1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Schedule & Location'), findsOneWidget);
    expect(find.text('05:00 PM - 11:00 PM (6h)'), findsOneWidget);
    expect(find.text('Get Directions in Maps'), findsOneWidget);
    expect(find.text('Apply Before'), findsOneWidget);
  });

  testWidgets('CreateEditEventScreen supports adding custom work category and per-service salary',
      (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const CreateEditEventScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('Buffet Server'), 300, scrollable: mainScroll);
    await tester.tap(find.text('Buffet Server'));
    await tester.pumpAndSettle();

    expect(find.text('Members & Salary per Service'), findsOneWidget);
    expect(find.text('Members *'), findsOneWidget);
    expect(find.text('Salary (₹) *'), findsOneWidget);

    await tester.tap(find.text('Add Work Category'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).last, 'Banana Leaf Server');
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();

    expect(find.text('Banana Leaf Server'), findsNWidgets(2));
  });

  testWidgets(
      'WorkerEventDetailsScreen displays per-category member counts and applies for chosen category',
      (tester) async {
    final fakeWorker = _FakeWorkerRepository(withOpenMultiRoleEvent: true);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          workerRepositoryProvider.overrideWithValue(fakeWorker),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerEventDetailsScreen(eventId: 'ev-roles'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Select Work Category to Apply'), findsOneWidget);
    expect(find.textContaining('5 members required'), findsOneWidget);
    expect(find.textContaining('3 members required'), findsOneWidget);

    await tester.tap(find.text('Kitchen Helper / Prep'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Apply as Kitchen Helper / Prep'));
    await tester.pumpAndSettle();

    expect(fakeWorker.lastAppliedRoleSlug, 'kitchen-helper-prep');
    expect(fakeWorker.lastAppliedRoleName, 'Kitchen Helper / Prep');
  });

  testWidgets('OwnerRegisterScreen Fetch GPS populates business address, city, state, postal code',
      (tester) async {
    LocationHelper.debugOverrideFetcher = ({dio}) async => const LocationFetchResponse(
          status: LocationFetchStatus.success,
          location: LocationResult(
            9.9261,
            78.1487,
            area: 'Anna Nagar',
            city: 'Madurai',
            state: 'Tamil Nadu',
            postalCode: '625020',
            fullAddress: '80 Feet Road, Anna Nagar, Madurai, Tamil Nadu, 625020',
            displayLocation: 'Anna Nagar, Madurai',
          ),
        );
    addTearDown(() => LocationHelper.debugOverrideFetcher = null);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const OwnerRegisterScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;
    final fetchGpsBtn = find.text('Fetch GPS');
    await tester.scrollUntilVisible(fetchGpsBtn, 300, scrollable: mainScroll);
    await tester.tap(fetchGpsBtn);
    await tester.pumpAndSettle();

    expect(find.text('GPS Fetched ✓'), findsOneWidget);
    expect(find.textContaining('80 Feet Road, Anna Nagar'), findsOneWidget);
    expect(find.text('Madurai'), findsOneWidget);
    expect(find.text('Tamil Nadu'), findsOneWidget);
    expect(find.text('625020'), findsOneWidget);
  });

  testWidgets('CreateEditEventScreen fetches address from venue name and supports Fill Manually',
      (tester) async {
    LocationHelper.debugOverridePlaceSearcher = (query, {dio}) async => const [
          LocationResult(
            9.9261,
            78.1487,
            area: 'Anna Nagar',
            city: 'Madurai',
            state: 'Tamil Nadu',
            postalCode: '625020',
            fullAddress: 'Lakshmi Mahal, 80 Feet Road, Anna Nagar, Madurai, Tamil Nadu, 625020',
            displayLocation: 'Lakshmi Mahal, Madurai',
          ),
        ];
    addTearDown(() => LocationHelper.debugOverridePlaceSearcher = null);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepository()),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const CreateEditEventScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;
    final venueField = find.widgetWithText(TextFormField, '5. Venue Name *');
    await tester.scrollUntilVisible(venueField, 300, scrollable: mainScroll);
    await tester.enterText(venueField, 'MRC Mahal');
    await tester.pumpAndSettle();

    // No automatic dropdown appears while typing
    expect(find.text('Matching Addresses (tap to fill)'), findsNothing);

    await tester.tap(find.text('Fetch Address'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Lakshmi Mahal, 80 Feet Road'), findsOneWidget);
    expect(find.text('Madurai'), findsOneWidget);
    expect(find.text('Tamil Nadu'), findsOneWidget);
    expect(find.text('625020'), findsOneWidget);
    expect(find.text('Fill Manually'), findsOneWidget);
  });

  testWidgets('WorkerEventDetailsScreen allows rejected worker to apply again', (tester) async {
    final fakeWorker = _FakeWorkerRepository(
      withOpenMultiRoleEvent: true,
      rejectedApplication: true,
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          workerRepositoryProvider.overrideWithValue(fakeWorker),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerEventDetailsScreen(eventId: 'ev-rejected'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('Previous application was rejected: Slot check'), findsOneWidget);
    expect(find.text('Apply Again as Buffet Server'), findsOneWidget);

    await tester.tap(find.text('Apply Again as Buffet Server'));
    await tester.pumpAndSettle();

    expect(fakeWorker.lastAppliedRoleSlug, 'buffet-server');
  });

  testWidgets('EventApplicationsScreen shows live status counts including rejected',
      (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ownerRepositoryProvider.overrideWithValue(_FakeOwnerRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const EventApplicationsScreen(eventId: 'ev-1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Pending (1)'), findsOneWidget);
    expect(find.text('Accepted (15)'), findsOneWidget);
    expect(find.text('Rejected (2)'), findsOneWidget);
    expect(find.text('Rejected: 2'), findsOneWidget);
  });

  testWidgets('WorkerRegisterScreen Verify via WhatsApp launches wa.me URL and unlocks signup',
      (tester) async {
    Uri? launchedUri;
    MobileVerificationCard.debugOverrideUrlLauncher = (uri) async {
      launchedUri = uri;
      return true;
    };
    addTearDown(() => MobileVerificationCard.debugOverrideUrlLauncher = null);

    final fakeAuth = _FakeAuthRepository(whatsappPollStatus: 'verified');

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _FakeAuthNotifier()),
          authRepositoryProvider.overrideWithValue(fakeAuth),
          sharedRepositoryProvider.overrideWithValue(_FakeSharedRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const WorkerRegisterScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final mainScroll = find.byType(Scrollable).first;
    final createBtnFinder = find.widgetWithText(ElevatedButton, 'Create Worker Account');

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Mobile Number *'),
      '9811122233',
    );
    await tester.scrollUntilVisible(
      find.text('Verify via WhatsApp'),
      300,
      scrollable: mainScroll,
    );
    await tester.tap(find.text('Verify via WhatsApp'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(launchedUri, isNotNull);
    expect(launchedUri!.host, 'wa.me');
    expect(launchedUri!.queryParameters['text'], startsWith('VERIFY '));
    await tester.scrollUntilVisible(
      find.text('Check Status'),
      200,
      scrollable: mainScroll,
    );
    expect(find.text('Check Status'), findsOneWidget);

    await tester.tap(find.text('Check Status'));
    await tester.pumpAndSettle();

    expect(find.text('Mobile Number Verified via WhatsApp'), findsOneWidget);
    await tester.scrollUntilVisible(createBtnFinder, 300, scrollable: mainScroll);
    expect(tester.widget<ElevatedButton>(createBtnFinder).onPressed, isNotNull);
  });

  testWidgets('MobileVerificationCard surfaces SMS fallback prompt when sender phone is hidden',
      (tester) async {
    MobileVerificationCard.debugOverrideUrlLauncher = (_) async => true;
    addTearDown(() => MobileVerificationCard.debugOverrideUrlLauncher = null);

    final fakeAuth = _FakeAuthRepository(
      whatsappPollStatus: 'pending',
      whatsappHint: 'sender_hidden',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(fakeAuth),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: MobileVerificationCard(
                purpose: 'REGISTER',
                getRawMobile: () => '9876543210',
                getCountryCode: () => 'IN',
                isVerified: false,
                onWhatsappVerified: (_) {},
                onSmsOtpVerified: (_) {},
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Verify via WhatsApp'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.tap(find.text('Check Status'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(
      find.textContaining('WhatsApp did not share your phone number'),
      findsOneWidget,
    );
    expect(find.text('Use SMS OTP Fallback'), findsOneWidget);
  });
}

class _FakeAuthRepository extends AuthRepository {
  final String whatsappPollStatus;
  final String? whatsappHint;

  _FakeAuthRepository({
    this.whatsappPollStatus = 'pending',
    this.whatsappHint,
  }) : super(dio: Dio(), tokenStorage: TokenStorage());

  @override
  Future<WhatsappChallengeStart> startWhatsappVerification({
    required String mobileNumber,
    String? countryCode,
    required String purpose,
    String? pendingSessionId,
    bool consentAccepted = true,
  }) async =>
      WhatsappChallengeStart(
        id: 'wa-ch-1',
        statusToken: 'status-secret-1',
        pendingSessionId: pendingSessionId ?? 'ps-1',
        sessionToken: 'session-secret-1',
        phoneE164: mobileNumber,
        url: 'https://wa.me/15550001111?text=VERIFY%200123456789abcdef0123456789abcdef',
        expiresInSeconds: 600,
        pollIntervalSeconds: 30,
      );

  @override
  Future<WhatsappChallengeStatus> pollWhatsappVerificationStatus({
    required String challengeId,
    required String statusToken,
  }) async =>
      WhatsappChallengeStatus(
        status: whatsappPollStatus,
        expiresInSeconds: 590,
        hint: whatsappHint,
        fallbackAvailable: true,
      );

  @override
  Future<Map<String, dynamic>> sendOtp({
    required String mobileNumber,
    required String purpose,
  }) async =>
      {'otpId': 'otp-1', 'devOtpPreview': '123456'};

  @override
  Future<bool> verifyOtp({
    required String mobileNumber,
    required String purpose,
    required String otp,
  }) async =>
      otp == '123456';
}

class _FakeAuthNotifier extends StateNotifier<AuthState> implements AuthNotifier {
  _FakeAuthNotifier() : super(const AuthState(status: AuthStatus.unauthenticated));

  @override
  Future<bool> login({
    required String mobileNumber,
    required String password,
    required String expectedRole,
  }) async =>
      false;

  @override
  Future<void> logout() async {}

  @override
  Future<void> refreshUser() async {}

  @override
  Future<bool> registerOwner(Map<String, dynamic> payload) async => false;

  @override
  Future<bool> registerWorker(Map<String, dynamic> payload) async => false;

  @override
  Future<void> restoreSession() async {}
}

class _FakeOwnerRepository extends OwnerRepository {
  _FakeOwnerRepository() : super(Dio());

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'owner': {
          'id': 'o1',
          'fullName': 'Rajesh Sharma',
          'businessName': 'Royal Spice Caterers',
        },
        'metrics': {
          'totalPublishedEvents': 12,
          'upcomingEvents': 3,
          'activeEvents': 2,
          'totalApplications': 45,
          'pendingApplications': 8,
          'confirmedWorkers': 24,
          'remainingVacancies': 6,
          'completedEvents': 9,
        },
        'unreadNotifications': 2,
        'upcomingEvents': [
          {
            'id': 'ev-1',
            'title': 'Grand Wedding Gala',
            'eventDate': '2026-12-28',
            'startTime': '17:00',
            'endTime': '23:00',
            'city': 'Bengaluru',
            'status': 'PUBLISHED',
            'workersRequired': 20,
            'confirmedWorkersCount': 15,
            'salaryAmount': '500',
            'salaryBasis': 'PER_DAY',
          },
        ],
      };

  @override
  Future<Map<String, dynamic>> getEventApplications(
    String eventId, {
    String? status,
  }) async =>
      {
        'eventSummary': {
          'id': eventId,
          'title': 'Grand Wedding Gala',
          'workersRequired': 20,
          'confirmedWorkersCount': 15,
          'remainingVacancies': 5,
          'statusCounts': {
            'pending': 1,
            'accepted': 15,
            'rejected': 2,
            'withdrawn': 0,
            'completed': 0,
            'total': 18,
          },
        },
        'applications': [
          EventApplicationModel(
            id: 'app-1',
            eventId: eventId,
            status: 'PENDING',
            appliedAt: DateTime(2026, 12, 18, 10, 0),
            worker: const ApplicantSummary(
              id: 'wp-1',
              userId: 'u-1',
              fullName: 'Arun Kumar',
              mobileNumber: '+919811122233',
              canContactDirectly: true,
              currentLocation: 'Indiranagar, Bengaluru',
              experienceYears: 4,
              categories: ['Buffet Server'],
              languagesKnown: ['English', 'Tamil'],
            ),
          ),
        ],
      };

  @override
  Future<Map<String, dynamic>> getAttendance(String eventId) async => {
        'event': {'id': eventId, 'title': 'Grand Wedding Gala', 'status': 'PUBLISHED'},
        'summary': {
          'totalConfirmed': 1,
          'present': 0,
          'absent': 0,
          'unmarked': 1,
        },
        'workers': const [
          AttendanceWorkerModel(
            attendanceId: 'att-1',
            applicationId: 'app-1',
            workerProfileId: 'wp-1',
            fullName: 'Arun Kumar',
            mobileNumber: '+919811122233',
            status: 'UNMARKED',
          ),
        ],
      };
}

class _FakeWorkerRepository extends WorkerRepository {
  final bool withOpenMultiRoleEvent;
  final bool rejectedApplication;
  _FakeWorkerRepository({
    this.withOpenMultiRoleEvent = false,
    this.rejectedApplication = false,
  }) : super(Dio());
  String? lastMyWorkTab;
  String? lastAppliedRoleSlug;
  String? lastAppliedRoleName;

  @override
  Future<void> applyForEvent(
    String eventId, {
    String? coverNote,
    String? appliedRoleSlug,
    String? appliedRoleName,
  }) async {
    lastAppliedRoleSlug = appliedRoleSlug;
    lastAppliedRoleName = appliedRoleName;
  }

  @override
  Future<List<EventApplicationModel>> getMyWork({String? tab}) async {
    lastMyWorkTab = tab;
    if (tab == 'ACCEPTED') {
      return [
        EventApplicationModel(
          id: 'app-acc-1',
          eventId: 'ev-1',
          status: 'ACCEPTED',
          appliedAt: DateTime(2026, 12, 18),
          event: EventModel(
            id: 'ev-1',
            title: 'royal',
            description: 'Buffet serving',
            eventDate: DateTime(2026, 12, 23),
            startTime: '17:00',
            endTime: '23:00',
            venueName: 'mahaal',
            address: 'Madurai Main Rd',
            city: 'madurai',
            state: 'Tamil Nadu',
            postalCode: '625001',
            workersRequired: 20,
            confirmedWorkersCount: 6,
            remainingVacancies: 14,
            salaryAmount: 500,
            salaryBasis: 'PER_SHIFT',
            applicationClosingDate: DateTime(2026, 12, 22),
            status: 'PUBLISHED',
            ownerBusinessName: 'abdur catering',
            ownerMobileNumber: '+919800011122',
          ),
        ),
      ];
    }
    return const [];
  }

  @override
  Future<Map<String, dynamic>> getDashboard() async => {
        'worker': {
          'id': 'w1',
          'fullName': 'Arun Kumar',
          'currentLocation': 'GPS (9.9261, 78.1487)',
          'city': 'Bengaluru',
        },
        'summary': {
          'pendingApplications': 2,
          'upcomingAcceptedEvents': 1,
          'completedWork': 5,
          'unreadNotifications': 1,
        },
        'recommendedJobs': [
          {
            'id': 'ev-1',
            'title': 'Grand Wedding Gala',
            'eventDate': '2026-12-28',
            'startTime': '17:00',
            'endTime': '23:00',
            'venueName': 'Palace Grounds',
            'address': 'Jayamahal Rd',
            'city': 'Bengaluru',
            'state': 'Karnataka',
            'postalCode': '560006',
            'status': 'PUBLISHED',
            'workersRequired': 20,
            'confirmedWorkersCount': 6,
            'remainingVacancies': 14,
            'salaryAmount': 1400,
            'salaryBasis': 'PER_SHIFT',
            'applicationClosingDate': '2026-12-26',
            'foodAvailable': true,
            'uniformAvailable': true,
          },
        ],
        'latestJobs': [],
        'upcomingAcceptedEvents': [],
      };

  @override
  Future<EventModel> getEventDetails(String eventId, {double? lat, double? lng}) async {
    if (withOpenMultiRoleEvent) {
      return EventModel(
        id: eventId,
        title: 'Grand Wedding Feast',
        description: 'Traditional wedding catering',
        eventDate: DateTime(2026, 12, 23),
        startTime: '17:00',
        endTime: '23:00',
        venueName: 'mahaal',
        address: 'maahaal 1',
        city: 'madurai',
        state: 'tamil nadu',
        postalCode: '625001',
        workersRequired: 8,
        confirmedWorkersCount: 3,
        remainingVacancies: 5,
        salaryAmount: 450,
        salaryBasis: 'PER_DAY',
        applicationClosingDate: DateTime(2026, 12, 21, 11, 7),
        status: 'PUBLISHED',
        myApplicationStatus: rejectedApplication ? 'REJECTED' : null,
        myApplicationRejectionReason: rejectedApplication ? 'Slot check' : null,
        ownerBusinessName: 'abdur catering',
        roleRequirements: const [
          EventRoleRequirement(
            id: 'rr1',
            categoryName: 'Buffet Server',
            categorySlug: 'buffet-server',
            workersNeeded: 5,
            confirmedCount: 2,
            remainingVacancies: 3,
            salaryAmount: 650,
          ),
          EventRoleRequirement(
            id: 'rr2',
            categoryName: 'Kitchen Helper / Prep',
            categorySlug: 'kitchen-helper-prep',
            workersNeeded: 3,
            confirmedCount: 1,
            remainingVacancies: 2,
            salaryAmount: 450,
          ),
        ],
      );
    }
    return EventModel(
        id: eventId,
        title: 'royal',
        description: 'royal at mahaal, madurai',
        eventDate: DateTime(2026, 12, 23),
        startTime: '17:00',
        endTime: '23:00',
        venueName: 'mahaal',
        address: 'maahaal 1',
        city: 'madurai',
        state: 'tamil nadu',
        postalCode: '625001',
        workersRequired: 10,
        confirmedWorkersCount: 1,
        remainingVacancies: 9,
        salaryAmount: 500,
        salaryBasis: 'PER_SHIFT',
        applicationClosingDate: DateTime(2026, 12, 21, 11, 7),
        status: 'PUBLISHED',
        myApplicationStatus: 'ACCEPTED',
        ownerBusinessName: 'abdur catering',
        ownerMobileNumber: '+919800011122',
      );
  }

  @override
  Future<List<EventModel>> discoverEvents(Map<String, dynamic> filters) async => [
        EventModel(
          id: 'ev-1',
          title: 'Grand Wedding Gala',
          description: 'Buffet serving',
          eventDate: DateTime(2026, 12, 28),
          startTime: '17:00',
          endTime: '23:00',
          venueName: 'Palace Grounds',
          address: 'Jayamahal Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560006',
          workersRequired: 20,
          confirmedWorkersCount: 6,
          remainingVacancies: 14,
          salaryAmount: 1400,
          salaryBasis: 'PER_SHIFT',
          applicationClosingDate: DateTime(2026, 12, 26),
          status: 'PUBLISHED',
          ownerBusinessName: 'Royal Spice Caterers',
          distanceKm: 2.4,
        ),
      ];
}

class _FakeSharedRepository extends SharedRepository {
  _FakeSharedRepository() : super(Dio());
  bool markedAllRead = false;

  @override
  Future<({List<CategoryItem> eventCategories, List<CategoryItem> workerCategories})>
      getCategories() async => (
            eventCategories: const [
              CategoryItem(id: 'ec1', name: 'Wedding & Marriage', slug: 'wedding-marriage'),
            ],
            workerCategories: const [
              CategoryItem(id: 'wc1', name: 'Buffet Server', slug: 'buffet-server'),
            ],
          );

  @override
  Future<CategoryItem> createCustomWorkerCategory(String name) async {
    final clean = name.trim();
    final slug = clean.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-');
    return CategoryItem(id: 'wc-$slug', name: clean, slug: slug);
  }

  @override
  Future<({List<NotificationItemModel> items, int unreadCount})> getNotifications({
    int page = 1,
  }) async =>
      (
        unreadCount: markedAllRead ? 0 : 1,
        items: [
          NotificationItemModel(
            id: 'n1',
            type: 'APPLICATION_ACCEPTED',
            title: 'Application Accepted!',
            body: 'You are confirmed for Grand Wedding Gala.',
            isRead: markedAllRead,
            createdAt: DateTime(2026, 12, 17, 15, 0),
          ),
        ],
      );

  @override
  Future<void> markAllNotificationsRead() async {
    markedAllRead = true;
  }
}
