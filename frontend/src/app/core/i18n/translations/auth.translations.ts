import { AppLanguage } from '../app-language';

export interface AuthTranslations {
  passwordRetry: {
    paused: string;
    tryAgainIn: (seconds: number) => string;
  };
  passwordVisibility: {
    show: string;
    hide: string;
  };
  sessionLock: {
    warningTitle: string;
    warningMessage: string;
    continueWorking: string;
    continuing: string;
    lockedTitle: string;
    lockedMessage: string;
    resume: string;
    resuming: string;
    discard: string;
    discardWarning: string;
    invalid: string;
    unavailable: string;
  };
  demo: {
    title: string;
    enter: string;
    sharedData: string;
    signInWithAccount: string;
    nextScheduledCheck: string;
    resetNow: string;
    confirmReset: string;
    resetting: string;
    resetStatus: {
      CLEAN: string;
      QUEUED: string;
      COOLDOWN: string;
      LIMIT_REACHED: string;
    };
    reconnecting: string;
    statusUnavailable: string;
    retry: string;
    resetFailed: string;
    reloadRequired: string;
  };
  login: {
    passwordChanged: string;
    passwordChangeUnconfirmed: string;
    forgotPassword: string;
    logoAlt: string;
    title: string;
    username: string;
    password: string;
    rememberMe: string;
    rememberMeHint: string;
    submit: string;
    submitting: string;
    navigating: string;
    checkingSession: string;
    sessionUnavailable: string;
    sessionEnded: string;
    accountChangedTitle: string;
    accountChanged: string;
    sessionActiveTitle: string;
    sessionActive: string;
    continueSession: string;
    destinationUnavailable: string;
    openHome: string;
    refreshAccount: string;
    sessionRestoredRetry: string;
    dismissRetryNotice: string;
    endingSession: string;
    endSessionFailed: string;
    signOutUnconfirmed: string;
    finishSignOut: string;
    retry: string;
    errors: {
      usernameRequired: string;
      passwordRequired: string;
      invalidCredentials: string;
      loginFailed: string;
      accountDeletionForbidden: string;
    };
  };
}

export const AUTH_TRANSLATIONS = {
  es: {
    passwordRetry: {
      paused: 'Demasiados intentos.',
      tryAgainIn: (seconds: number) => {
        const minutes = Math.ceil(seconds / 60);
        const wait =
          seconds >= 60
            ? `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
            : `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`;
        return `Podés volver a intentar en ${wait}.`;
      },
    },
    passwordVisibility: { show: 'Mostrar contraseña', hide: 'Ocultar contraseña' },
    sessionLock: {
      warningTitle: 'Bloqueo por inactividad',
      warningMessage: 'La pantalla se bloqueará en',
      continueWorking: 'Seguir trabajando',
      continuing: 'Renovando sesión…',
      lockedTitle: 'Pantalla bloqueada',
      lockedMessage:
        'Ingresá la contraseña de la misma cuenta. Tu trabajo se conserva solo en esta pestaña.',
      resume: 'Retomar mi trabajo',
      resuming: 'Verificando…',
      discard: 'Descartar y cerrar sesión',
      discardWarning: 'Si cerrás sesión, perderás los cambios sin guardar.',
      invalid: 'Revisá la contraseña de la cuenta que estaba abierta.',
      unavailable: 'No pudimos completar la acción. Volvé a intentarlo.',
    },
    demo: {
      title: 'Demo de CatWorld',
      enter: 'Entrar a la demo',
      sharedData:
        'Probá CatWorld con datos de ejemplo. Los demás visitantes pueden ver los cambios que hagas. La demo vuelve a empezar periódicamente.',
      signInWithAccount: 'Entrar con una cuenta registrada',
      nextScheduledCheck: 'Próxima revisión automática de la demo',
      resetNow: 'Solicitar reinicio',
      confirmReset: 'El reinicio borra los cambios de todos los visitantes. ¿Querés continuar?',
      resetting: 'Solicitando reinicio…',
      resetStatus: {
        CLEAN: 'La demo ya tiene los datos de ejemplo originales.',
        QUEUED: 'Reinicio solicitado. Podés entrar cuando termine.',
        COOLDOWN: 'Esperá un momento antes de pedir otro reinicio.',
        LIMIT_REACHED:
          'Por hoy, la demo llegó al límite de reinicios. Si necesitás otro, contactá a quien te la compartió.',
      },
      reconnecting: 'Reconectando con la demo…',
      statusUnavailable: 'No pudimos consultar el estado de la demo.',
      retry: 'Reintentar',
      resetFailed: 'No se pudo solicitar el reinicio. Intentá de nuevo en un momento.',
      reloadRequired: 'Se restablecieron los datos de la demo. ¿Querés recargar para continuar?',
    },
    login: {
      passwordChanged: 'Cambiaste tu contraseña. Volvé a ingresar con la nueva.',
      forgotPassword: '¿Olvidaste tu contraseña?',
      passwordChangeUnconfirmed:
        'No pudimos confirmar el cambio. Probá ingresar con la contraseña nueva.',
      logoAlt: 'Logo de CatWorld',
      title: 'Iniciar sesión',
      username: 'Usuario',
      password: 'Contraseña',
      rememberMe: 'Mantener la sesión iniciada',
      rememberMeHint: 'Solo en equipos personales, por hasta 30 días.',
      submit: 'Entrar',
      submitting: 'Entrando...',
      navigating: 'Abriendo CatWorld…',
      checkingSession: 'Comprobando la sesión…',
      sessionUnavailable: 'No pudimos comprobar tu sesión. Volvé a intentarlo.',
      sessionEnded: 'La sesión de esta pestaña terminó. Iniciá sesión para continuar.',
      accountChangedTitle: 'Cambió la cuenta',
      accountChanged: 'Actualizá para continuar con la sesión iniciada en este navegador.',
      sessionActiveTitle: 'Sesión iniciada',
      sessionActive: 'Podés continuar con la sesión abierta en este navegador.',
      continueSession: 'Continuar',
      destinationUnavailable: 'No pudimos abrir la página solicitada.',
      openHome: 'Ir al inicio',
      refreshAccount: 'Actualizar',
      sessionRestoredRetry: 'Se restableció tu sesión. Volvé a intentar el cambio.',
      dismissRetryNotice: 'Entendido',
      endingSession: 'Cerrando sesión…',
      endSessionFailed: 'No pudimos cerrar tu sesión. Volvé a intentarlo.',
      signOutUnconfirmed: 'No pudimos abrir CatWorld ni confirmar el cierre de sesión.',
      finishSignOut: 'Completar cierre de sesión',
      retry: 'Reintentar',
      errors: {
        usernameRequired: 'Ingresá tu usuario.',
        passwordRequired: 'Ingresá tu contraseña.',
        invalidCredentials: 'Revisá el usuario y la contraseña.',
        loginFailed: 'No pudimos iniciar sesión. Volvé a intentarlo.',
        accountDeletionForbidden:
          'Tu sesión ya no permite eliminar esa cuenta. Iniciá sesión de nuevo para continuar.',
      },
    },
  },
  en: {
    passwordRetry: {
      paused: 'Too many attempts.',
      tryAgainIn: (seconds: number) => {
        const minutes = Math.ceil(seconds / 60);
        const wait =
          seconds >= 60
            ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
            : `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
        return `You can try again in ${wait}.`;
      },
    },
    passwordVisibility: { show: 'Show password', hide: 'Hide password' },
    sessionLock: {
      warningTitle: 'Inactivity lock',
      warningMessage: 'Your screen will lock in',
      continueWorking: 'Keep working',
      continuing: 'Renewing your session…',
      lockedTitle: 'Screen locked',
      lockedMessage: 'Enter the password for the same account. Your work is kept only in this tab.',
      resume: 'Resume my work',
      resuming: 'Verifying…',
      discard: 'Discard and sign out',
      discardWarning: 'Signing out will discard any unsaved changes.',
      invalid: 'Check the password for the account that was signed in.',
      unavailable: 'We couldn’t complete the action. Try again.',
    },
    demo: {
      title: 'CatWorld demo',
      enter: 'Enter demo',
      sharedData:
        'Try CatWorld with sample data. Other visitors can see your changes. The demo resets periodically.',
      signInWithAccount: 'Sign in with an existing account',
      nextScheduledCheck: 'Next automatic reset check',
      resetNow: 'Request reset',
      confirmReset: 'Resetting the demo erases changes made by all visitors. Continue?',
      resetting: 'Requesting reset…',
      resetStatus: {
        CLEAN: 'The demo already has its original sample data.',
        QUEUED: 'Reset requested. You can sign in when it finishes.',
        COOLDOWN: 'Wait a moment before requesting another reset.',
        LIMIT_REACHED:
          'Today’s reset limit has been reached. Contact the person who shared the demo if you need another reset.',
      },
      reconnecting: 'Reconnecting to the demo…',
      statusUnavailable: 'We couldn’t check the demo status.',
      retry: 'Retry',
      resetFailed: 'The reset could not be requested. Try again in a moment.',
      reloadRequired: 'The demo data has been reset. Reload to continue?',
    },
    login: {
      passwordChanged: 'Your password has changed. Sign in with the new password.',
      forgotPassword: 'Forgot your password?',
      passwordChangeUnconfirmed:
        'We couldn’t confirm the change. Try signing in with the new password.',
      logoAlt: 'CatWorld logo',
      title: 'Sign in',
      username: 'Username',
      password: 'Password',
      rememberMe: 'Keep me signed in',
      rememberMeHint: 'Only on a personal device, for up to 30 days.',
      submit: 'Sign in',
      submitting: 'Logging in...',
      navigating: 'Opening CatWorld…',
      checkingSession: 'Checking your session…',
      sessionUnavailable: 'We couldn’t check your session. Try again.',
      sessionEnded: 'This tab’s session ended. Sign in to continue.',
      accountChangedTitle: 'Account changed',
      accountChanged: 'Refresh to continue with the session active in this browser.',
      sessionActiveTitle: 'Signed in',
      sessionActive: 'You can continue with the session active in this browser.',
      continueSession: 'Continue',
      destinationUnavailable: 'We couldn’t open the requested page.',
      openHome: 'Go to home',
      refreshAccount: 'Refresh',
      sessionRestoredRetry: 'Your session was restored. Try the change again.',
      dismissRetryNotice: 'Got it',
      endingSession: 'Signing out…',
      endSessionFailed: 'We couldn’t sign you out. Try again.',
      signOutUnconfirmed: 'We couldn’t open CatWorld or confirm that you were signed out.',
      finishSignOut: 'Finish signing out',
      retry: 'Retry',
      errors: {
        usernameRequired: 'Enter your username.',
        passwordRequired: 'Enter your password.',
        invalidCredentials: 'Check your username and password.',
        loginFailed: 'We couldn’t sign you in. Try again.',
        accountDeletionForbidden:
          'Your session no longer permits deleting that account. Log in again to continue.',
      },
    },
  },
} satisfies Record<AppLanguage, AuthTranslations>;
