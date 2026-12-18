import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/authentication/providers/auth_provider.dart';
import '../../features/authentication/screens/forgot_password_screen.dart';
import '../../features/authentication/screens/login_screen.dart';
import '../../features/authentication/screens/otp_verification_screen.dart';
import '../../features/authentication/screens/owner_register_screen.dart';
import '../../features/authentication/screens/welcome_role_screen.dart';
import '../../features/authentication/screens/worker_register_screen.dart';
import '../../features/notifications/notifications_screen.dart';
import '../../features/owner/applications/event_applications_screen.dart';
import '../../features/owner/attendance/event_attendance_screen.dart';
import '../../features/owner/dashboard/owner_dashboard_screen.dart';
import '../../features/owner/events/create_edit_event_screen.dart';
import '../../features/owner/events/owner_events_screen.dart';
import '../../features/owner/profile/owner_profile_screen.dart';
import '../../features/shared/navigation_shells.dart';
import '../../features/shared/splash_screen.dart';
import '../../features/worker/dashboard/worker_dashboard_screen.dart';
import '../../features/worker/discover/worker_discover_screen.dart';
import '../../features/worker/discover/worker_event_details_screen.dart';
import '../../features/worker/my_work/worker_my_work_screen.dart';
import '../../features/worker/profile/worker_profile_screen.dart';

CustomTransitionPage<void> _fadePage(GoRouterState state, Widget child) {
  return CustomTransitionPage<void>(
    key: state.pageKey,
    transitionDuration: const Duration(milliseconds: 420),
    reverseTransitionDuration: const Duration(milliseconds: 260),
    child: child,
    transitionsBuilder: (_, animation, __, child) {
      return FadeTransition(
        opacity: CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
        ),
        child: child,
      );
    },
  );
}

class _RouterRefreshNotifier extends ChangeNotifier {
  void ping() => notifyListeners();
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier();
  ref.listen<AuthState>(authProvider, (_, __) => refreshNotifier.ping());
  ref.listen<bool>(splashCompletedProvider, (_, __) => refreshNotifier.ping());
  ref.onDispose(refreshNotifier.dispose);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final auth = ref.read(authProvider);
      final splashReady = ref.read(splashCompletedProvider);
      final loc = state.matchedLocation;

      // Stay on Splash until both animation polish & initial auth resolution finish
      if (loc == '/splash') {
        if (!splashReady ||
            auth.status == AuthStatus.initial ||
            auth.status == AuthStatus.initError) {
          return null;
        }
      }

      if (auth.status == AuthStatus.initial || auth.status == AuthStatus.initError) {
        return loc == '/splash' ? null : '/splash';
      }

      final isPublicRoute = loc == '/welcome' ||
          loc.startsWith('/login') ||
          loc.startsWith('/register') ||
          loc == '/forgot-password';

      if (auth.status == AuthStatus.sessionExpired) {
        if (isPublicRoute) return null;
        final targetRole = (auth.previousRole?.toUpperCase() == 'OWNER')
            ? 'OWNER'
            : 'WORKER';
        return '/login/$targetRole?expired=1';
      }

      if (auth.status == AuthStatus.unauthenticated) {
        return isPublicRoute ? null : '/welcome';
      }

      final user = auth.user;
      if (user == null) return '/welcome';

      if (!user.isMobileVerified) {
        return loc == '/verify-otp' ? null : '/verify-otp';
      }

      if (user.isOwner) {
        if (loc == '/splash' ||
            loc == '/verify-otp' ||
            isPublicRoute ||
            loc.startsWith('/worker')) {
          return '/owner/dashboard';
        }
      } else if (user.isWorker) {
        if (loc == '/splash' ||
            loc == '/verify-otp' ||
            isPublicRoute ||
            loc.startsWith('/owner')) {
          return '/worker/dashboard';
        }
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        pageBuilder: (_, state) => _fadePage(state, const SplashScreen()),
      ),
      GoRoute(
        path: '/welcome',
        pageBuilder: (_, state) => _fadePage(state, const WelcomeRoleScreen()),
      ),
      GoRoute(
        path: '/login/:role',
        pageBuilder: (_, state) => _fadePage(
          state,
          LoginScreen(
            role: state.pathParameters['role'] ?? 'WORKER',
            sessionExpired: state.uri.queryParameters['expired'] == '1',
          ),
        ),
      ),
      GoRoute(
        path: '/register/owner',
        builder: (_, __) => const OwnerRegisterScreen(),
      ),
      GoRoute(
        path: '/register/worker',
        builder: (_, __) => const WorkerRegisterScreen(),
      ),
      GoRoute(
        path: '/verify-otp',
        pageBuilder: (_, state) => _fadePage(state, const OtpVerificationScreen()),
      ),
      GoRoute(
        path: '/forgot-password',
        builder: (_, __) => const ForgotPasswordScreen(),
      ),
      GoRoute(
        path: '/notifications',
        builder: (_, __) => const NotificationsScreen(),
      ),

      // Catering Owner Shell & Screens
      ShellRoute(
        builder: (_, __, child) => OwnerNavShell(child: child),
        routes: [
          GoRoute(
            path: '/owner/dashboard',
            pageBuilder: (_, state) => _fadePage(state, const OwnerDashboardScreen()),
          ),
          GoRoute(
            path: '/owner/events',
            builder: (_, __) => const OwnerEventsScreen(),
          ),
          GoRoute(
            path: '/owner/profile',
            builder: (_, __) => const OwnerProfileScreen(),
          ),
        ],
      ),
      GoRoute(
        path: '/owner/events/create',
        builder: (_, __) => const CreateEditEventScreen(),
      ),
      GoRoute(
        path: '/owner/events/:id/edit',
        builder: (_, state) => CreateEditEventScreen(eventId: state.pathParameters['id']),
      ),
      GoRoute(
        path: '/owner/events/:id/applications',
        builder: (_, state) =>
            EventApplicationsScreen(eventId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/owner/events/:id/attendance',
        builder: (_, state) =>
            EventAttendanceScreen(eventId: state.pathParameters['id']!),
      ),

      // Catering Worker Shell & Screens
      ShellRoute(
        builder: (_, __, child) => WorkerNavShell(child: child),
        routes: [
          GoRoute(
            path: '/worker/dashboard',
            pageBuilder: (_, state) => _fadePage(state, const WorkerDashboardScreen()),
          ),
          GoRoute(
            path: '/worker/discover',
            builder: (_, __) => const WorkerDiscoverScreen(),
          ),
          GoRoute(
            path: '/worker/my-work',
            builder: (_, state) => WorkerMyWorkScreen(
              initialTab: state.uri.queryParameters['tab'],
            ),
          ),
          GoRoute(
            path: '/worker/profile',
            builder: (_, __) => const WorkerProfileScreen(),
          ),
        ],
      ),
      GoRoute(
        path: '/worker/events/:id',
        builder: (_, state) =>
            WorkerEventDetailsScreen(eventId: state.pathParameters['id']!),
      ),
    ],
  );
});
