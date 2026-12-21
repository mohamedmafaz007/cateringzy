import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/app_constants.dart';
import '../../core/l10n/app_l10n.dart';
import '../authentication/providers/auth_provider.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen>
    with TickerProviderStateMixin {
  late final AnimationController _entranceController;
  late final AnimationController _highlightController;

  late final Animation<double> _backgroundFade;
  late final Animation<double> _logoScale;
  late final Animation<double> _logoFade;
  late final Animation<double> _brandFade;
  late final Animation<Offset> _brandSlide;
  late final Animation<double> _taglineFade;
  late final Animation<Offset> _taglineSlide;
  late final Animation<double> _loaderFade;

  Timer? _minDurationTimer;
  Timer? _slowStartTimer;
  Timer? _maxTimeoutTimer;
  bool _minDurationElapsed = false;
  bool _showSlowStartHint = false;
  bool _completed = false;
  bool _animationsConfigured = false;

  @override
  void initState() {
    super.initState();

    _entranceController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1750),
    );

    _highlightController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2400),
    );

    // 1. Background & soft radial glow entrance
    _backgroundFade = CurvedAnimation(
      parent: _entranceController,
      curve: const Interval(0.0, 0.35, curve: Curves.easeOut),
    );

    // 2. Official logo smooth scale & fade-in (no bounce, no rotation)
    _logoScale = Tween<double>(begin: 0.86, end: 1.0).animate(
      CurvedAnimation(
        parent: _entranceController,
        curve: const Interval(0.08, 0.56, curve: Curves.easeOutCubic),
      ),
    );
    _logoFade = CurvedAnimation(
      parent: _entranceController,
      curve: const Interval(0.06, 0.45, curve: Curves.easeOut),
    );

    // 4. Cateringzy brand & tagline gentle staggered upward reveal
    _brandFade = CurvedAnimation(
      parent: _entranceController,
      curve: const Interval(0.40, 0.76, curve: Curves.easeOut),
    );
    _brandSlide = Tween<Offset>(
      begin: const Offset(0, 0.16),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(
        parent: _entranceController,
        curve: const Interval(0.40, 0.76, curve: Curves.easeOutCubic),
      ),
    );

    _taglineFade = CurvedAnimation(
      parent: _entranceController,
      curve: const Interval(0.56, 0.90, curve: Curves.easeOut),
    );
    _taglineSlide = Tween<Offset>(
      begin: const Offset(0, 0.14),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(
        parent: _entranceController,
        curve: const Interval(0.56, 0.90, curve: Curves.easeOutCubic),
      ),
    );

    // 5. Minimal loading indicator reveal
    _loaderFade = CurvedAnimation(
      parent: _entranceController,
      curve: const Interval(0.68, 1.0, curve: Curves.easeOut),
    );

    // Remove native launch screen immediately after first Flutter frame paints
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!kIsWeb) {
        try {
          FlutterNativeSplash.remove();
        } catch (_) {}
      }
      _tryProceed();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_animationsConfigured) return;
    _animationsConfigured = true;

    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (reduceMotion) {
      _entranceController.value = 1.0;
      _highlightController.value = 0.25;
      _minDurationTimer = Timer(const Duration(milliseconds: 250), () {
        if (!mounted) return;
        _minDurationElapsed = true;
        _tryProceed();
      });
    } else {
      _entranceController.forward();
      _highlightController.repeat();
      _minDurationTimer = Timer(const Duration(milliseconds: 1650), () {
        if (!mounted) return;
        _minDurationElapsed = true;
        _tryProceed();
      });
    }

    // Let users know when the cloud server is waking from sleep
    _slowStartTimer = Timer(const Duration(seconds: 6), () {
      if (!mounted || _completed) return;
      setState(() => _showSlowStartHint = true);
    });

    // Never remain indefinitely if initialization stalls unexpectedly
    _maxTimeoutTimer = Timer(const Duration(seconds: 78), () {
      if (!mounted || _completed) return;
      final auth = ref.read(authProvider);
      if (auth.status == AuthStatus.initial) {
        ref.read(authProvider.notifier).restoreSession();
      }
    });
  }

  void _tryProceed() {
    if (!mounted || _completed || !_minDurationElapsed) return;
    final auth = ref.read(authProvider);
    if (auth.status == AuthStatus.initial || auth.status == AuthStatus.initError) {
      return;
    }

    _completed = true;
    _slowStartTimer?.cancel();
    _highlightController.stop();
    ref.read(splashCompletedProvider.notifier).state = true;
  }

  @override
  void dispose() {
    _minDurationTimer?.cancel();
    _slowStartTimer?.cancel();
    _maxTimeoutTimer?.cancel();
    _entranceController.dispose();
    _highlightController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    ref.listen<AuthState>(authProvider, (_, next) {
      if (next.status != AuthStatus.initial && next.status != AuthStatus.initError) {
        _tryProceed();
      }
    });

    final size = MediaQuery.sizeOf(context);
    final logoSize = math.min(size.width * 0.48, size.height * 0.28).clamp(132.0, 224.0);
    final isCompactHeight = size.height < 620;
    final isInitError =
        authState.status == AuthStatus.initError && !authState.isBusy;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: const SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.light,
        statusBarBrightness: Brightness.dark,
        systemNavigationBarColor: AppColors.splashEmeraldDark,
        systemNavigationBarIconBrightness: Brightness.light,
      ),
      child: Scaffold(
        backgroundColor: AppColors.splashEmeraldDeep,
        body: Container(
          width: double.infinity,
          height: double.infinity,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                AppColors.splashEmeraldDeep,
                AppColors.splashEmeraldDark,
              ],
            ),
          ),
          child: Stack(
            fit: StackFit.expand,
            children: [
              // Layer 1: Subtle radial lighting & minimalist golden orbital hairlines
              FadeTransition(
                opacity: _backgroundFade,
                child: RepaintBoundary(
                  child: CustomPaint(
                    painter: _SplashBackdropPainter(),
                  ),
                ),
              ),

              // Layer 2–5: Main centered branding + safe bottom indicator
              SafeArea(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    return SingleChildScrollView(
                      physics: const NeverScrollableScrollPhysics(),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(minHeight: constraints.maxHeight),
                        child: Padding(
                          padding: EdgeInsets.symmetric(
                            horizontal: 24,
                            vertical: isCompactHeight ? 16 : 28,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const SizedBox(height: 8),

                              // Centerpiece: Exact official circular Cateringzy logo + perimeter golden sheen
                              Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  FadeTransition(
                                    opacity: _logoFade,
                                    child: ScaleTransition(
                                      scale: _logoScale,
                                      child: SizedBox(
                                        width: logoSize + 18,
                                        height: logoSize + 18,
                                        child: Stack(
                                          alignment: Alignment.center,
                                          children: [
                                            // Soft ambient shadow behind logo
                                            Container(
                                              width: logoSize,
                                              height: logoSize,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                boxShadow: [
                                                  BoxShadow(
                                                    color: Colors.black
                                                        .withValues(alpha: 0.34),
                                                    blurRadius: 28,
                                                    offset: const Offset(0, 12),
                                                  ),
                                                  BoxShadow(
                                                    color: AppColors.splashGoldenOrange
                                                        .withValues(alpha: 0.14),
                                                    blurRadius: 34,
                                                    spreadRadius: 2,
                                                  ),
                                                ],
                                              ),
                                            ),

                                            // Official unmodified circular Cateringzy logo
                                            SizedBox(
                                              width: logoSize,
                                              height: logoSize,
                                              child: Image.asset(
                                                AppConstants.logoAsset,
                                                fit: BoxFit.contain,
                                              ),
                                            ),

                                            // Animation 3: Restrained golden perimeter highlight
                                            Positioned.fill(
                                              child: IgnorePointer(
                                                child: RepaintBoundary(
                                                  child: AnimatedBuilder(
                                                    animation: _highlightController,
                                                    builder: (_, __) {
                                                      return CustomPaint(
                                                        painter:
                                                            _GoldenPerimeterHighlightPainter(
                                                          progress:
                                                              _highlightController.value,
                                                          radius: (logoSize / 2) + 3.5,
                                                        ),
                                                      );
                                                    },
                                                  ),
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),

                                  SizedBox(height: isCompactHeight ? 18 : 26),

                                  // Animation 4: Brand & tagline reveal
                                  SlideTransition(
                                    position: _brandSlide,
                                    child: FadeTransition(
                                      opacity: _brandFade,
                                      child: Text(
                                        AppConstants.appName,
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          fontSize: isCompactHeight ? 26 : 30,
                                          fontWeight: FontWeight.w800,
                                          color: AppColors.white,
                                          letterSpacing: -0.4,
                                          height: 1.1,
                                        ),
                                      ),
                                    ),
                                  ),
                                  SizedBox(height: isCompactHeight ? 6 : 8),
                                  SlideTransition(
                                    position: _taglineSlide,
                                    child: FadeTransition(
                                      opacity: _taglineFade,
                                      child: Row(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Container(
                                            width: 18,
                                            height: 1.2,
                                            color: AppColors.splashGoldenOrange
                                                .withValues(alpha: 0.72),
                                          ),
                                          const SizedBox(width: 10),
                                          Flexible(
                                            child: Text(
                                              context.tr(
                                                AppConstants.tagline,
                                                'இணை • பணியமர்த்து • பரிமாறு',
                                              ),
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: isCompactHeight ? 12.5 : 13.5,
                                                fontWeight: FontWeight.w600,
                                                color: AppColors.splashWarmCream
                                                    .withValues(alpha: 0.90),
                                                letterSpacing: 1.1,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 10),
                                          Container(
                                            width: 18,
                                            height: 1.2,
                                            color: AppColors.splashGoldenOrange
                                                .withValues(alpha: 0.72),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              ),

                              // Bottom loading indicator OR graceful error recovery
                              FadeTransition(
                                opacity: _loaderFade,
                                child: isInitError
                                    ? _ErrorRecoveryPanel(
                                        message: authState.errorMessage ??
                                            'Unable to connect to Cateringzy server.',
                                        onRetry: () {
                                          ref
                                              .read(authProvider.notifier)
                                              .restoreSession();
                                        },
                                        onGoToSignIn: () async {
                                          await ref
                                              .read(authProvider.notifier)
                                              .logout();
                                        },
                                      )
                                    : Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const SizedBox(
                                            width: 22,
                                            height: 22,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2.3,
                                              color: AppColors.splashGoldenOrange,
                                              backgroundColor: Color(0x33FFFDF2),
                                            ),
                                          ),
                                          const SizedBox(height: 12),
                                          Text(
                                            _showSlowStartHint
                                                ? context.tr(
                                                    'Waking up server... Please wait.',
                                                    'சேவையகம் தயாராகிறது... காத்திருக்கவும்.',
                                                  )
                                                : context.tr(
                                                    'Connecting Opportunities...',
                                                    'வாய்ப்புகளை இணைக்கிறது...',
                                                  ),
                                            textAlign: TextAlign.center,
                                            style: TextStyle(
                                              fontSize: 12.5,
                                              fontWeight: FontWeight.w600,
                                              color: AppColors.splashWarmCream
                                                  .withValues(alpha: 0.80),
                                              letterSpacing: 0.4,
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
            ],
          ),
        ),
      ),
    );
  }
}

class _ErrorRecoveryPanel extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  final VoidCallback onGoToSignIn;

  const _ErrorRecoveryPanel({
    required this.message,
    required this.onRetry,
    required this.onGoToSignIn,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.splashEmeraldDark.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: AppColors.splashGoldenOrange.withValues(alpha: 0.40),
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            message,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: AppColors.splashWarmCream,
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              ElevatedButton(
                onPressed: onRetry,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.splashGoldenOrange,
                  foregroundColor: AppColors.splashEmeraldDark,
                  minimumSize: const Size(110, 40),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                  ),
                ),
                child: Text(
                  context.tr('Retry', 'மீண்டும் முயற்சி'),
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
              ),
              const SizedBox(width: 10),
              TextButton(
                onPressed: onGoToSignIn,
                style: TextButton.styleFrom(
                  foregroundColor: AppColors.splashWarmCream,
                  minimumSize: const Size(96, 40),
                ),
                child: Text(context.tr('Sign In', 'உள்நுழை')),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SplashBackdropPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height * 0.44);
    final maxDim = math.max(size.width, size.height);

    // Subtle warm radial glow behind logo
    final glowPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          AppColors.splashWarmCream.withValues(alpha: 0.11),
          AppColors.splashGoldenOrange.withValues(alpha: 0.05),
          Colors.transparent,
        ],
        stops: const [0.0, 0.45, 1.0],
      ).createShader(Rect.fromCircle(center: center, radius: maxDim * 0.42));
    canvas.drawCircle(center, maxDim * 0.42, glowPaint);

    // Restrained minimalist golden circular orbital lines
    final ringPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0
      ..color = AppColors.splashGoldenOrange.withValues(alpha: 0.10);

    final baseRadius = math.min(size.width, size.height) * 0.34;
    canvas.drawCircle(center, baseRadius, ringPaint);

    ringPaint.color = AppColors.splashGoldenOrange.withValues(alpha: 0.06);
    canvas.drawCircle(center, baseRadius * 1.32, ringPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _GoldenPerimeterHighlightPainter extends CustomPainter {
  final double progress;
  final double radius;

  const _GoldenPerimeterHighlightPainter({
    required this.progress,
    required this.radius,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final rect = Rect.fromCircle(center: center, radius: radius);

    // Subtle static inner hairline
    final subtleTrack = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0
      ..color = AppColors.splashGoldenOrange.withValues(alpha: 0.22);
    canvas.drawCircle(center, radius, subtleTrack);

    // Travelling golden highlight arc around the circular border
    final startAngle = (progress * 2 * math.pi) - (math.pi / 2);
    final sweepShader = SweepGradient(
      startAngle: 0,
      endAngle: math.pi * 2,
      transform: GradientRotation(startAngle),
      colors: [
        Colors.transparent,
        AppColors.splashGoldenOrange.withValues(alpha: 0.85),
        AppColors.splashWarmCream.withValues(alpha: 0.95),
        Colors.transparent,
      ],
      stops: const [0.0, 0.14, 0.22, 0.38],
    ).createShader(rect);

    final arcPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.6
      ..strokeCap = StrokeCap.round
      ..shader = sweepShader;

    canvas.drawCircle(center, radius, arcPaint);
  }

  @override
  bool shouldRepaint(covariant _GoldenPerimeterHighlightPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.radius != radius;
}

