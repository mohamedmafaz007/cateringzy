import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/map_location_picker.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../core/widgets/state_views.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/shared_repository.dart';
import '../../../data/repositories/worker_repository.dart';
import '../../authentication/providers/auth_provider.dart';

class WorkerProfileScreen extends ConsumerStatefulWidget {
  const WorkerProfileScreen({super.key});

  @override
  ConsumerState<WorkerProfileScreen> createState() => _WorkerProfileScreenState();
}

class _WorkerProfileScreenState extends ConsumerState<WorkerProfileScreen> {
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _expYearsCtrl = TextEditingController();
  final _prevExpCtrl = TextEditingController();

  WorkerProfileModel? _profile;
  List<CategoryItem> _allCategories = [];
  final Set<String> _selectedSlugs = {};
  final Set<String> _selectedLanguages = {};
  bool _loading = true;
  bool _saving = false;
  bool _fetchingGps = false;
  double? _lat;
  double? _lng;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        ref.read(workerRepositoryProvider).getProfile(),
        ref.read(sharedRepositoryProvider).getCategories(),
      ]);
      final p = results[0] as WorkerProfileModel;
      final cats = results[1] as ({
        List<CategoryItem> eventCategories,
        List<CategoryItem> workerCategories,
      });
      final user = ref.read(authProvider).user;

      if (!mounted) return;
      _profile = p;
      _allCategories = cats.workerCategories;
      _nameCtrl.text = p.fullName;
      _emailCtrl.text = user?.email ?? '';
      _locationCtrl.text = p.currentLocation;
      _cityCtrl.text = p.city ?? '';
      _addressCtrl.text = p.address;
      _lat = p.latitude;
      _lng = p.longitude;
      _expYearsCtrl.text = p.experienceYears.toString();
      _prevExpCtrl.text = p.previousExperience ?? '';
      _selectedSlugs
        ..clear()
        ..addAll(p.categories.map((c) => c.slug));
      _selectedLanguages
        ..clear()
        ..addAll(p.languagesKnown);
    } catch (e) {
      if (mounted) _error = e.toString();
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _locationCtrl.dispose();
    _cityCtrl.dispose();
    _addressCtrl.dispose();
    _expYearsCtrl.dispose();
    _prevExpCtrl.dispose();
    super.dispose();
  }

  Future<void> _uploadPhoto() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1024);
    if (file == null) return;
    try {
      final url = await ref.read(sharedRepositoryProvider).uploadProfileImage(file);
      await ref.read(workerRepositoryProvider).updateProfile({'profileImageUrl': url});
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  void _applyProfileLocation(LocationResult loc) {
    final cleanArea = loc.bestLabel;
    setState(() {
      _lat = loc.latitude;
      _lng = loc.longitude;
      if (cleanArea != null && cleanArea.isNotEmpty) {
        _locationCtrl.text = cleanArea;
      }
      if (loc.city != null && loc.city!.isNotEmpty) {
        _cityCtrl.text = loc.city!;
      }
      if (loc.fullAddress != null && loc.fullAddress!.isNotEmpty) {
        _addressCtrl.text = loc.fullAddress!;
      }
    });
  }

  Future<void> _fetchProfileGps() async {
    setState(() => _fetchingGps = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: ref.read(dioProvider));
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        _applyProfileLocation(loc);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              loc.bestLabel != null
                  ? '${context.tr('Location updated', 'இருப்பிடம் புதுப்பிக்கப்பட்டது')}: ${loc.bestLabel}'
                  : context.tr('GPS location updated', 'GPS இருப்பிடம் புதுப்பிக்கப்பட்டது'),
            ),
            backgroundColor: AppColors.primaryGreen,
          ),
        );
      } else {
        LocationHelper.showLocationError(
          context,
          res.status,
          onPickOnMap: _pickProfileOnMap,
        );
      }
    } finally {
      if (mounted) setState(() => _fetchingGps = false);
    }
  }

  Future<void> _pickProfileOnMap() async {
    final picked = await showMapLocationPickerSheet(
      context: context,
      dio: ref.read(dioProvider),
      initialLatitude: _lat,
      initialLongitude: _lng,
      title: context.tr('Pin Current Location', 'தற்போதைய இடத்தைத் தேர்ந்தெடுக்கவும்'),
    );
    if (!mounted || picked == null) return;
    _applyProfileLocation(picked);
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(workerRepositoryProvider).updateProfile({
        'fullName': _nameCtrl.text.trim(),
        if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
        'currentLocation': _locationCtrl.text.trim(),
        'city': _cityCtrl.text.trim(),
        'address': _addressCtrl.text.trim(),
        if (_lat != null) 'latitude': _lat,
        if (_lng != null) 'longitude': _lng,
        'experienceYears': int.tryParse(_expYearsCtrl.text.trim()) ?? 0,
        'previousExperience': _prevExpCtrl.text.trim(),
        'preferredCategories': _selectedSlugs.toList(),
        'languagesKnown': _selectedLanguages.toList(),
      });
      await ref.read(authProvider.notifier).refreshUser();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(context.tr('Profile saved', 'சுயவிவரம் சேமிக்கப்பட்டது')),
          backgroundColor: AppColors.success,
        ),
      );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _showChangePasswordDialog() async {
    await showChangePasswordDialog(
      context,
      onUpdate: (currentPassword, newPassword) async {
        await ref.read(authRepositoryProvider).changePassword(
              currentPassword: currentPassword,
              newPassword: newPassword,
            );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final completion = _profile?.profileCompletionPercent ?? 0;
    final completedJobs = _profile?.workHistoryCount ?? 0;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Worker Profile', 'பணியாளர் சுயவிவரம்')),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: Center(child: LanguageSwitcherPill()),
          ),
        ],
      ),
      body: SafeArea(
        child: _loading
            ? const SkeletonListView()
            : _error != null
                ? ErrorStateView(message: _error!, onRetry: _load)
                : SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(18),
                          decoration: BoxDecoration(
                            color: AppColors.emeraldFeature,
                            borderRadius: BorderRadius.circular(22),
                          ),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  GestureDetector(
                                    onTap: _uploadPhoto,
                                    child: Stack(
                                      children: [
                                        CircleAvatar(
                                          radius: 36,
                                          backgroundColor: AppColors.white,
                                          backgroundImage:
                                              _profile?.profileImageUrl != null
                                                  ? NetworkImage(
                                                      _profile!.profileImageUrl!)
                                                  : null,
                                          child: _profile?.profileImageUrl == null
                                              ? const Icon(Icons.person_rounded,
                                                  size: 36, color: AppColors.primaryGreen)
                                              : null,
                                        ),
                                        Positioned(
                                          bottom: 0,
                                          right: 0,
                                          child: Container(
                                            padding: const EdgeInsets.all(5),
                                            decoration: const BoxDecoration(
                                              color: AppColors.accentGold,
                                              shape: BoxShape.circle,
                                            ),
                                            child: const Icon(
                                              Icons.camera_alt_rounded,
                                              size: 14,
                                              color: AppColors.textDark,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _profile?.fullName ??
                                              context.tr(
                                                'Catering Worker',
                                                'கேட்டரிங் பணியாளர்',
                                              ),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 18,
                                            fontWeight: FontWeight.w800,
                                            color: AppColors.white,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          user?.mobileNumber ?? '',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color:
                                                AppColors.white.withValues(alpha: 0.85),
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 10, vertical: 4),
                                          decoration: BoxDecoration(
                                            color:
                                                AppColors.white.withValues(alpha: 0.16),
                                            borderRadius: BorderRadius.circular(12),
                                          ),
                                          child: Text(
                                            context.tr(
                                              '$completedJobs shifts completed',
                                              '$completedJobs பணிகள் முடிந்தன',
                                            ),
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                              color: AppColors.accentGold,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 16),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    context.tr('Profile Completion', 'சுயவிவர நிறைவு'),
                                    style: const TextStyle(
                                      color: AppColors.white,
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  Text(
                                    '$completion%',
                                    style: const TextStyle(
                                      color: AppColors.accentGold,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: LinearProgressIndicator(
                                  value: (completion / 100).clamp(0, 1).toDouble(),
                                  minHeight: 7,
                                  color: AppColors.accentGold,
                                  backgroundColor:
                                      AppColors.white.withValues(alpha: 0.22),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 14),
                        const LanguageContinueCard(compact: true),
                        const SizedBox(height: 14),
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  context.tr('Personal & Location', 'தனிப்பட்ட & இருப்பிட விவரம்'),
                                  style: const TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _nameCtrl,
                                  label: context.tr('Full Name', 'முழு பெயர்'),
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _emailCtrl,
                                  label: context.tr('Email', 'மின்னஞ்சல்'),
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _locationCtrl,
                                  label: context.tr('Current Location', 'தற்போதைய இடம்'),
                                ),
                                const SizedBox(height: 10),
                                Row(
                                  children: [
                                    Expanded(
                                      child: OutlinedButton.icon(
                                        onPressed: _fetchingGps ? null : _fetchProfileGps,
                                        style: OutlinedButton.styleFrom(
                                          minimumSize: const Size(0, 44),
                                          backgroundColor:
                                              _lat != null ? AppColors.primaryGreenLight : null,
                                        ),
                                        icon: _fetchingGps
                                            ? const SizedBox(
                                                width: 16,
                                                height: 16,
                                                child: CircularProgressIndicator(strokeWidth: 2),
                                              )
                                            : Icon(
                                                _lat != null
                                                    ? Icons.check_circle_rounded
                                                    : Icons.gps_fixed_rounded,
                                                size: 18,
                                              ),
                                        label: Text(
                                          _lat != null
                                              ? context.tr('GPS Fetched ✓', 'GPS பெறப்பட்டது ✓')
                                              : context.tr('Fetch GPS', 'GPS பெறு'),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: OutlinedButton.icon(
                                        onPressed: _pickProfileOnMap,
                                        style: OutlinedButton.styleFrom(
                                          minimumSize: const Size(0, 44),
                                        ),
                                        icon: const Icon(Icons.map_rounded, size: 18),
                                        label: Text(
                                          context.tr('Pick on Map', 'வரைபடத்தில் தேர்வு'),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _cityCtrl,
                                  label: context.tr('City', 'நகரம்'),
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _addressCtrl,
                                  label: context.tr('Address', 'முகவரி'),
                                  maxLines: 2,
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  context.tr(
                                    'Experience & Catering Roles',
                                    'அனுபவம் & கேட்டரிங் பணிகள்',
                                  ),
                                  style: const TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _expYearsCtrl,
                                  label: context.tr(
                                    'Experience (Years)',
                                    'அனுபவம் (ஆண்டுகள்)',
                                  ),
                                  keyboardType: TextInputType.number,
                                ),
                                const SizedBox(height: 14),
                                AppTextField(
                                  controller: _prevExpCtrl,
                                  label: context.tr(
                                    'Previous Catering Experience',
                                    'முந்தைய கேட்டரிங் அனுபவம்',
                                  ),
                                  maxLines: 2,
                                ),
                                const SizedBox(height: 16),
                                Text(
                                  context.tr(
                                    'Preferred Work Categories',
                                    'விருப்பமான பணி பிரிவுகள்',
                                  ),
                                  style: const TextStyle(
                                      fontSize: 13.5, fontWeight: FontWeight.w700),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: _allCategories.map((cat) {
                                    final selected = _selectedSlugs.contains(cat.slug);
                                    return FilterChip(
                                      label: Text(context.l10n.category(cat.name)),
                                      selected: selected,
                                      onSelected: (v) {
                                        setState(() {
                                          if (v) {
                                            _selectedSlugs.add(cat.slug);
                                          } else {
                                            _selectedSlugs.remove(cat.slug);
                                          }
                                        });
                                      },
                                    );
                                  }).toList(),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  context.tr('Languages Known', 'தெரிந்த மொழிகள்'),
                                  style: const TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  children: AppConstants.commonLanguages.map((lang) {
                                    final selected = _selectedLanguages.contains(lang);
                                    return FilterChip(
                                      label: Text(context.l10n.languageName(lang)),
                                      selected: selected,
                                      onSelected: (v) {
                                        setState(() {
                                          if (v) {
                                            _selectedLanguages.add(lang);
                                          } else {
                                            _selectedLanguages.remove(lang);
                                          }
                                        });
                                      },
                                    );
                                  }).toList(),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),
                        PrimaryButton(
                          label: context.tr('Save Profile', 'சுயவிவரத்தை சேமி'),
                          isLoading: _saving,
                          onPressed: _save,
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: _showChangePasswordDialog,
                          icon: const Icon(Icons.lock_reset_rounded),
                          label: Text(
                            context.tr('Change Password', 'கடவுச்சொல் மாற்று'),
                          ),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: () async {
                            final ok = await showConfirmDialog(
                              context,
                              title: context.tr('Logout', 'வெளியேறு'),
                              message: context.tr(
                                'Sign out from this device?',
                                'இந்தச் சாதனத்திலிருந்து வெளியேறவா?',
                              ),
                              confirmLabel: context.tr('Logout', 'வெளியேறு'),
                            );
                            if (ok) {
                              await ref.read(authProvider.notifier).logout();
                            }
                          },
                          icon: const Icon(Icons.logout_rounded, color: AppColors.error),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.error,
                            side: const BorderSide(color: AppColors.error),
                          ),
                          label: Text(context.tr('Logout', 'வெளியேறு')),
                        ),
                        const SizedBox(height: 16),
                      ],
                    ),
                  ),
      ),
    );
  }
}
