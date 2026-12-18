import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/auth_repository.dart';

enum AuthStatus {
  initial,
  unauthenticated,
  authenticated,
  sessionExpired,
  initError,
}

class AuthState {
  final AuthStatus status;
  final UserModel? user;
  final bool isBusy;
  final String? errorMessage;
  final String? previousRole;

  const AuthState({
    this.status = AuthStatus.initial,
    this.user,
    this.isBusy = false,
    this.errorMessage,
    this.previousRole,
  });

  AuthState copyWith({
    AuthStatus? status,
    UserModel? user,
    bool clearUser = false,
    bool? isBusy,
    String? errorMessage,
    String? previousRole,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: clearUser ? null : (user ?? this.user),
      isBusy: isBusy ?? this.isBusy,
      errorMessage: errorMessage,
      previousRole: previousRole ?? this.previousRole,
    );
  }
}

final splashCompletedProvider = StateProvider<bool>((ref) => false);

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref.watch(authRepositoryProvider));
});

class AuthNotifier extends StateNotifier<AuthState> {
  final AuthRepository _repo;
  Future<void>? _restoreInFlight;

  AuthNotifier(this._repo) : super(const AuthState()) {
    restoreSession();
  }

  Future<void> restoreSession() {
    if (_restoreInFlight != null) return _restoreInFlight!;
    _restoreInFlight = _doRestoreSession().whenComplete(() {
      _restoreInFlight = null;
    });
    return _restoreInFlight!;
  }

  Future<void> _doRestoreSession() async {
    state = state.copyWith(isBusy: true, errorMessage: null);
    final result = await _repo.restoreSessionDetailed();
    if (!mounted) return;

    switch (result.status) {
      case SessionRestoreStatus.authenticated:
        state = AuthState(
          status: AuthStatus.authenticated,
          user: result.user,
          previousRole: result.user?.role,
        );
        break;
      case SessionRestoreStatus.sessionExpired:
        state = AuthState(
          status: AuthStatus.sessionExpired,
          previousRole: result.previousRole,
          errorMessage: result.errorMessage,
        );
        break;
      case SessionRestoreStatus.networkError:
        state = AuthState(
          status: AuthStatus.initError,
          previousRole: result.previousRole,
          errorMessage: result.errorMessage,
        );
        break;
      case SessionRestoreStatus.unauthenticated:
        state = const AuthState(status: AuthStatus.unauthenticated);
        break;
    }
  }

  Future<void> refreshUser() async {
    final result = await _repo.restoreSessionDetailed();
    if (!mounted) return;
    if (result.status == SessionRestoreStatus.authenticated && result.user != null) {
      state = state.copyWith(
        status: AuthStatus.authenticated,
        user: result.user,
        previousRole: result.user!.role,
      );
    } else if (result.status == SessionRestoreStatus.sessionExpired) {
      state = AuthState(
        status: AuthStatus.sessionExpired,
        previousRole: result.previousRole,
        errorMessage: result.errorMessage,
      );
    }
  }

  Future<bool> login({
    required String mobileNumber,
    required String password,
    required String expectedRole,
  }) async {
    state = state.copyWith(isBusy: true, errorMessage: null);
    try {
      final user = await _repo.login(
        mobileNumber: mobileNumber,
        password: password,
        expectedRole: expectedRole,
      );
      state = AuthState(
        status: AuthStatus.authenticated,
        user: user,
        previousRole: user.role,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isBusy: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> registerOwner(Map<String, dynamic> payload) async {
    state = state.copyWith(isBusy: true, errorMessage: null);
    try {
      final user = await _repo.registerOwner(payload);
      state = AuthState(
        status: AuthStatus.authenticated,
        user: user,
        previousRole: user.role,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isBusy: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> registerWorker(Map<String, dynamic> payload) async {
    state = state.copyWith(isBusy: true, errorMessage: null);
    try {
      final user = await _repo.registerWorker(payload);
      state = AuthState(
        status: AuthStatus.authenticated,
        user: user,
        previousRole: user.role,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isBusy: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<void> logout() async {
    await _repo.logout();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}
