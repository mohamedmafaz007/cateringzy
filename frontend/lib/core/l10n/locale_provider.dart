import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../network/dio_client.dart';
import '../network/token_storage.dart';

class LocaleState {
  final Locale locale;
  final bool shouldShowLanguagePrompt;
  final bool initialized;

  const LocaleState({
    this.locale = const Locale('en'),
    this.shouldShowLanguagePrompt = false,
    this.initialized = false,
  });

  bool get isTamil => locale.languageCode == 'ta';

  LocaleState copyWith({
    Locale? locale,
    bool? shouldShowLanguagePrompt,
    bool? initialized,
  }) {
    return LocaleState(
      locale: locale ?? this.locale,
      shouldShowLanguagePrompt:
          shouldShowLanguagePrompt ?? this.shouldShowLanguagePrompt,
      initialized: initialized ?? this.initialized,
    );
  }
}

final localeProvider = StateNotifierProvider<LocaleNotifier, LocaleState>((ref) {
  return LocaleNotifier(ref.watch(tokenStorageProvider));
});

class LocaleNotifier extends StateNotifier<LocaleState> {
  final TokenStorage _storage;

  LocaleNotifier(this._storage, {LocaleState? initialState})
      : super(initialState ?? const LocaleState()) {
    if (initialState == null) {
      _loadSavedLocale();
    }
  }

  Future<void> _loadSavedLocale() async {
    try {
      final saved = await _storage.getSavedLocale();
      if (!mounted) return;
      if (saved == 'ta' || saved == 'en') {
        state = LocaleState(
          locale: Locale(saved!),
          shouldShowLanguagePrompt: false,
          initialized: true,
        );
      } else {
        // Check if platform storage actually responded (non-test runtime)
        // Save/read worked and returned null -> prompt user once on welcome
        state = state.copyWith(
          shouldShowLanguagePrompt: true,
          initialized: true,
        );
      }
    } catch (_) {
      if (mounted) {
        state = state.copyWith(initialized: true, shouldShowLanguagePrompt: false);
      }
    }
  }

  Future<void> setLanguage(String languageCode) async {
    final normalized = languageCode == 'ta' ? 'ta' : 'en';
    state = LocaleState(
      locale: Locale(normalized),
      shouldShowLanguagePrompt: false,
      initialized: true,
    );
    await _storage.saveLocale(normalized);
  }

  Future<void> toggleLanguage() async {
    final next = state.isTamil ? 'en' : 'ta';
    await setLanguage(next);
  }

  void dismissPrompt() {
    if (state.shouldShowLanguagePrompt) {
      state = state.copyWith(shouldShowLanguagePrompt: false);
    }
  }
}

