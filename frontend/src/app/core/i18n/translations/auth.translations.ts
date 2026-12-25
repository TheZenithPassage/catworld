import { AppLanguage } from '../app-language';

export interface AuthTranslations {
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
    logoAlt: string;
    title: string;
    username: string;
    password: string;
    submit: string;
    submitting: string;
    navigating: string;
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
      logoAlt: 'Logo de CatWorld',
      title: 'Iniciar sesión',
      username: 'Usuario',
      password: 'Contraseña',
      submit: 'Entrar',
      submitting: 'Entrando...',
      navigating: 'Abriendo CatWorld…',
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
      logoAlt: 'CatWorld logo',
      title: 'Sign in',
      username: 'Username',
      password: 'Password',
      submit: 'Sign in',
      submitting: 'Logging in...',
      navigating: 'Opening CatWorld…',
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
