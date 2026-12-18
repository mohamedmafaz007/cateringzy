import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/cateringzy_logo.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/repositories/auth_repository.dart';
import '../providers/auth_provider.dart';
import '../widgets/mobile_verification_card.dart';

class OtpVerificationScreen extends ConsumerStatefulWidget {
  const OtpVerificationScreen({super.key});

  @override
  ConsumerState<OtpVerificationScreen> createState() =>
      _OtpVerificationScreenState();
}

class _OtpVerificationScreenState extends ConsumerState<OtpVerificationScreen>
    with WidgetsBindingObserver {
  final _otpCtrl = TextEditingController();
  bool _otpSent = false;
  bool _sending = false;
  bool _verifying = false;
  bool _startingWhatsapp = false;
  WhatsappChallengeStart? _activeChallenge;
  String? _whatsappHint;
  String? _whatsappError;
  Timer? _pollTimer;
  bool _pollingInFlight = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _activeChallenge != null) {
      _pollWhatsappOnce();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _otpCtrl.dispose();
    super.dispose();
  }

  Future<void> _startWhatsapp() async {
    final mobile = ref.read(authProvider).user?.mobileNumber;
    if (mobile == null || mobile.isEmpty) return;

    _pollTimer?.cancel();
    setState(() {
      _startingWhatsapp = true;
      _whatsappError = null;
      _whatsappHint = null;
    });
    try {
      final challenge =
          await ref.read(authRepositoryProvider).startWhatsappVerification(
                mobileNumber: mobile,
                purpose: 'LOGIN',
                consentAccepted: true,
              );
      if (!mounted) return;
      setState(() => _activeChallenge = challenge);
      _pollTimer = Timer.periodic(
        Duration(seconds: challenge.pollIntervalSeconds < 2 ? 3 : challenge.pollIntervalSeconds),
        (_) => _pollWhatsappOnce(),
      );
      final uri = Uri.parse(challenge.url);
      final launcher = MobileVerificationCard.debugOverrideUrlLauncher;
      if (launcher != null) {
        await launcher(uri);
      } else {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      if (mounted) setState(() => _whatsappError = e.toString());
    } finally {
      if (mounted) setState(() => _startingWhatsapp = false);
    }
  }

  Future<void> _pollWhatsappOnce() async {
    final challenge = _activeChallenge;
    if (challenge == null || _pollingInFlight) return;
    _pollingInFlight = true;
    try {
      final status =
          await ref.read(authRepositoryProvider).pollWhatsappVerificationStatus(
                challengeId: challenge.id,
                statusToken: challenge.statusToken,
              );
      if (!mounted) return;
      if (status.isVerified) {
        _pollTimer?.cancel();
        final ok =
            await ref.read(authRepositoryProvider).completeWhatsappVerification(
                  challengeId: challenge.id,
                  sessionToken: challenge.sessionToken,
                );
        if (ok && mounted) {
          await ref.read(authProvider.notifier).refreshUser();
        }
      } else if (status.isExpired) {
        _pollTimer?.cancel();
        setState(() {
          _activeChallenge = null;
          _whatsappError = context.tr(
            'WhatsApp verification expired. Try again or use SMS OTP.',
            'WhatsApp சரிபார்ப்பு காலாவதியானது. மீண்டும் முயற்சிக்கவும் அல்லது SMS OTP பயன்படுத்தவும்.',
          );
        });
      } else if (status.hint != null) {
        setState(() => _whatsappHint = status.hint);
      }
    } catch (_) {
      // Retry on next poll interval
    } finally {
      _pollingInFlight = false;
    }
  }

  Future<void> _sendOtp() async {
    final mobile = ref.read(authProvider).user?.mobileNumber;
    if (mobile == null || mobile.isEmpty) return;

    setState(() => _sending = true);
    try {
      final res = await ref.read(authRepositoryProvider).sendOtp(
            mobileNumber: mobile,
            purpose: 'LOGIN',
          );
      if (!mounted) return;
      setState(() => _otpSent = true);
      final devCode = res['devOtpPreview'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            devCode != null
                ? context.tr(
                    'Verification OTP sent! Dev code: $devCode',
                    'சரிபார்ப்பு OTP அனுப்பப்பட்டது! (சோதனை குறியீடு: $devCode)',
                  )
                : context.tr(
                    'Verification OTP sent to $mobile',
                    '$mobile எண்ணுக்கு சரிபார்ப்பு OTP அனுப்பப்பட்டது',
                  ),
          ),
          backgroundColor: AppColors.primaryGreen,
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _verifyOtp() async {
    final mobile = ref.read(authProvider).user?.mobileNumber;
    final code = _otpCtrl.text.trim();
    if (mobile == null || code.length != 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Please enter the 6-digit OTP code',
              '6 இலக்க OTP குறியீட்டை உள்ளிடவும்',
            ),
          ),
        ),
      );
      return;
    }

    setState(() => _verifying = true);
    try {
      final verified = await ref.read(authRepositoryProvider).verifyOtp(
            mobileNumber: mobile,
            purpose: 'LOGIN',
            otp: code,
          );
      if (!mounted) return;
      if (verified) {
        await ref.read(authProvider.notifier).refreshUser();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          context.tr('Verify Mobile Number', 'மொபைல் சரிபார்ப்பு'),
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          const Center(child: LanguageSwitcherPill()),
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: TextButton(
              onPressed: () => ref.read(authProvider.notifier).logout(),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
              ),
              child: Text(context.tr('Sign Out', 'வெளியேறு')),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: CateringzyLogo(size: 84, showShadow: true)),
                  const SizedBox(height: 16),
                  Text(
                    context.tr(
                      'Mobile Verification Required',
                      'மொபைல் எண் சரிபார்ப்பு அவசியம்',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      color: AppColors.textDark,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    context.tr(
                      'Please verify ${user?.mobileNumber ?? 'your mobile number'} via 6-digit OTP to unlock your Cateringzy account.',
                      'உங்கள் கேட்டரிங்ஜி கணக்கைத் திறக்க ${user?.mobileNumber ?? 'மொபைல் எண்ணை'} 6 இலக்க OTP மூலம் சரிபார்க்கவும்.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 13.5,
                      color: AppColors.textMuted,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 20),
                  PrimaryButton(
                    label: context.tr(
                      'Verify via WhatsApp',
                      'WhatsApp மூலம் சரிபார்',
                    ),
                    isLoading: _startingWhatsapp,
                    icon: Icons.chat_rounded,
                    onPressed: _startWhatsapp,
                  ),
                  if (_activeChallenge != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: AppColors.primaryGreenLight,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              context.tr(
                                'Send the pre-filled WhatsApp message from ${user?.mobileNumber ?? ''}, then return here.',
                                '${user?.mobileNumber ?? ''} எண்ணிலிருந்து WhatsApp செய்தியை அனுப்பி திரும்பவும்.',
                              ),
                              style: const TextStyle(fontSize: 12.5),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (_whatsappHint == 'sender_hidden' || _whatsappHint == 'sender_mismatch') ...[
                    const SizedBox(height: 10),
                    Text(
                      _whatsappHint == 'sender_hidden'
                          ? context.tr(
                              'WhatsApp hid your sender phone (BSUID privacy mode). Use SMS OTP fallback below.',
                              'WhatsApp உங்கள் எண்ணைப் பகிரவில்லை. கீழே உள்ள SMS OTP முறையைப் பயன்படுத்தவும்.',
                            )
                          : context.tr(
                              'Received WhatsApp message from a different number. Use SMS OTP below.',
                              'வேறு எண்ணிலிருந்து WhatsApp செய்தி வந்தது. கீழே உள்ள SMS OTP முறையைப் பயன்படுத்தவும்.',
                            ),
                      style: const TextStyle(fontSize: 12.5, color: AppColors.error),
                    ),
                  ],
                  if (_whatsappError != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      _whatsappError!,
                      style: const TextStyle(fontSize: 12.5, color: AppColors.error),
                    ),
                  ],
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _sending ? null : _sendOtp,
                    icon: _sending
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.sms_outlined),
                    label: Text(
                      _otpSent
                          ? context.tr('Resend OTP', 'OTP மீண்டும் அனுப்பு')
                          : context.tr('Send Verification OTP', 'சரிபார்ப்பு OTP அனுப்பு'),
                    ),
                  ),
                  if (_otpSent) ...[
                    const SizedBox(height: 16),
                    AppTextField(
                      controller: _otpCtrl,
                      label: context.tr('6-Digit OTP Code', '6 இலக்க OTP குறியீடு'),
                      keyboardType: TextInputType.number,
                      prefixIcon: Icons.lock_clock_outlined,
                    ),
                    const SizedBox(height: 16),
                    PrimaryButton(
                      label: context.tr(
                        'Verify Mobile Number',
                        'மொபைல் எண்ணை சரிபார்க்கவும்',
                      ),
                      isLoading: _verifying,
                      onPressed: _verifyOtp,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
