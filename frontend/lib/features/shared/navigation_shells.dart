import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/l10n/app_l10n.dart';
import '../../data/services/push_notification_service.dart';

class OwnerNavShell extends ConsumerStatefulWidget {
  final Widget child;
  const OwnerNavShell({super.key, required this.child});

  @override
  ConsumerState<OwnerNavShell> createState() => _OwnerNavShellState();
}

class _OwnerNavShellState extends ConsumerState<OwnerNavShell> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(pushNotificationServiceProvider).init(
        onNotificationTap: (data) {
          final eventId = data['eventId']?.toString();
          if (eventId != null && mounted) {
            context.push('/owner/events/$eventId/applications');
          }
        },
        onForegroundMessage: (title, body, _) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('$title: $body')),
            );
          }
        },
      );
    });
  }

  int _indexForLocation(String location) {
    if (location.startsWith('/owner/events')) return 1;
    if (location.startsWith('/owner/profile')) return 2;
    return 0;
  }

  @override
  Widget build(BuildContext context) {
    final location = GoRouterState.of(context).matchedLocation;
    final currentIndex = _indexForLocation(location);

    return Scaffold(
      body: widget.child,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: currentIndex,
        onTap: (idx) {
          switch (idx) {
            case 0:
              context.go('/owner/dashboard');
              break;
            case 1:
              context.go('/owner/events');
              break;
            case 2:
              context.go('/owner/profile');
              break;
          }
        },
        items: [
          BottomNavigationBarItem(
            icon: const Icon(Icons.dashboard_outlined),
            activeIcon: const Icon(Icons.dashboard_rounded),
            label: context.tr('Dashboard', 'முகப்பு'),
          ),
          BottomNavigationBarItem(
            icon: const Icon(Icons.event_note_outlined),
            activeIcon: const Icon(Icons.event_note_rounded),
            label: context.tr('Events', 'நிகழ்வுகள்'),
          ),
          BottomNavigationBarItem(
            icon: const Icon(Icons.person_outline_rounded),
            activeIcon: const Icon(Icons.person_rounded),
            label: context.tr('Profile', 'சுயவிவரம்'),
          ),
        ],
      ),
    );
  }
}

class WorkerNavShell extends ConsumerStatefulWidget {
  final Widget child;
  const WorkerNavShell({super.key, required this.child});

  @override
  ConsumerState<WorkerNavShell> createState() => _WorkerNavShellState();
}

class _WorkerNavShellState extends ConsumerState<WorkerNavShell> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(pushNotificationServiceProvider).init(
        onNotificationTap: (data) {
          final screen = data['screen']?.toString();
          final eventId = data['eventId']?.toString();
          if (!mounted) return;
          if (screen == 'worker_my_work') {
            context.go('/worker/my-work?tab=ACCEPTED');
          } else if (eventId != null) {
            context.push('/worker/events/$eventId');
          }
        },
        onForegroundMessage: (title, body, _) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('$title: $body')),
            );
          }
        },
      );
    });
  }

  int _indexForLocation(String location) {
    if (location.startsWith('/worker/discover')) return 1;
    if (location.startsWith('/worker/my-work')) return 2;
    if (location.startsWith('/worker/profile')) return 3;
    return 0;
  }

  @override
  Widget build(BuildContext context) {
    final location = GoRouterState.of(context).matchedLocation;
    final currentIndex = _indexForLocation(location);

    return Scaffold(
      body: widget.child,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: currentIndex,
        onTap: (idx) {
          switch (idx) {
            case 0:
              context.go('/worker/dashboard');
              break;
            case 1:
              context.go('/worker/discover');
              break;
            case 2:
              context.go('/worker/my-work');
              break;
            case 3:
              context.go('/worker/profile');
              break;
          }
        },
        items: [
          BottomNavigationBarItem(
            icon: const Icon(Icons.home_outlined),
            activeIcon: const Icon(Icons.home_rounded),
            label: context.tr('Home', 'முகப்பு'),
          ),
          BottomNavigationBarItem(
            icon: const Icon(Icons.search_rounded),
            activeIcon: const Icon(Icons.manage_search_rounded),
            label: context.tr('Discover', 'தேடு'),
          ),
          BottomNavigationBarItem(
            icon: const Icon(Icons.work_outline_rounded),
            activeIcon: const Icon(Icons.work_rounded),
            label: context.tr('My Work', 'என் பணி'),
          ),
          BottomNavigationBarItem(
            icon: const Icon(Icons.person_outline_rounded),
            activeIcon: const Icon(Icons.person_rounded),
            label: context.tr('Profile', 'சுயவிவரம்'),
          ),
        ],
      ),
    );
  }
}

