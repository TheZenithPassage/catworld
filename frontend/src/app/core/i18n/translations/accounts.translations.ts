import { AppLanguage } from '../app-language';

export interface AccountsTranslations {
  title: string;
  loading: string;
  errorLoading: string;
  retry: string;
  empty: string;
  create: {
    title: string;
    demoCredentials: string;
    username: string;
    password: string;
    role: string;
    submit: string;
    submitting: string;
    errors: {
      usernameRequired: string;
      passwordRequired: string;
      invalidUsername: string;
      invalidPassword: string;
      duplicateUsername: string;
      createFailed: string;
    };
  };
  table: {
    username: string;
    role: string;
    enabled: string;
    actions: string;
  };
  you: string;
  quickAccess: string;
  roles: {
    admin: string;
    staff: string;
  };
  states: {
    enabled: string;
    disabled: string;
  };
  actions: {
    saveRole: string;
    enable: string;
    disable: string;
    deletePermanently: string;
    updating: string;
    deleting: string;
  };
  errors: {
    updateFailed: string;
    lastEnabledAdmin: string;
    notFound: string;
    invalidInput: string;
    deletionNotFound: string;
    deletionConflict: string;
    deletionFailed: string;
  };
}

export const ACCOUNTS_TRANSLATIONS = {
  es: {
    title: 'Cuentas de acceso',
    loading: 'Cargando cuentas…',
    errorLoading: 'No se pudieron cargar las cuentas.',
    retry: 'Reintentar',
    empty: 'No hay cuentas para mostrar.',
    create: {
      title: 'Nueva cuenta',
      demoCredentials: 'Usá un nombre de usuario y una contraseña inventados para esta demo.',
      username: 'Nombre de usuario',
      password: 'Contraseña',
      role: 'Nivel de acceso',
      submit: 'Crear cuenta',
      submitting: 'Creando…',
      errors: {
        usernameRequired: 'Elegí un nombre de usuario.',
        passwordRequired: 'Ingresá una contraseña.',
        invalidUsername: 'Ingresá un nombre de usuario de hasta 255 caracteres.',
        invalidPassword: 'La contraseña debe contener al menos un carácter válido.',
        duplicateUsername: 'Ya existe una cuenta con ese usuario. Elegí otro.',
        createFailed: 'No se pudo crear la cuenta.',
      },
    },
    table: {
      username: 'Nombre de usuario',
      role: 'Nivel de acceso',
      enabled: 'Estado',
      actions: 'Acciones',
    },
    you: 'Vos',
    quickAccess: 'Cuenta de acceso rápido',
    roles: {
      admin: 'Administrador',
      staff: 'Estándar',
    },
    states: {
      enabled: 'Habilitado',
      disabled: 'Deshabilitado',
    },
    actions: {
      saveRole: 'Guardar',
      enable: 'Habilitar',
      disable: 'Deshabilitar',
      deletePermanently: 'Eliminar de forma permanente',
      updating: 'Actualizando…',
      deleting: 'Eliminando…',
    },
    errors: {
      updateFailed: 'No se pudo actualizar la cuenta.',
      lastEnabledAdmin: 'Tiene que quedar al menos una cuenta administradora habilitada.',
      notFound: 'La cuenta ya no existe.',
      invalidInput: 'Revisá los datos de la cuenta y volvé a intentar.',
      deletionNotFound: 'La cuenta que intentabas eliminar ya no existe.',
      deletionConflict:
        'No pudimos eliminar la cuenta. Puede estar vinculada a registros o ser la última cuenta administradora habilitada.',
      deletionFailed: 'No se pudo eliminar la cuenta. Intentá de nuevo.',
    },
  },
  en: {
    title: 'Accounts',
    loading: 'Loading accounts…',
    errorLoading: 'Accounts could not be loaded.',
    retry: 'Retry',
    empty: 'There are no accounts to show.',
    create: {
      title: 'Create account',
      demoCredentials: 'Use a made-up username and password for this demo.',
      username: 'Username',
      password: 'Password',
      role: 'Role',
      submit: 'Create account',
      submitting: 'Creating…',
      errors: {
        usernameRequired: 'Enter a username.',
        passwordRequired: 'Enter a password.',
        invalidUsername: 'Enter a username of up to 255 characters.',
        invalidPassword: 'Password must contain at least one valid character.',
        duplicateUsername: 'That username is taken. Choose another.',
        createFailed: 'The account could not be created.',
      },
    },
    table: {
      username: 'Username',
      role: 'Role',
      enabled: 'Status',
      actions: 'Actions',
    },
    you: 'You',
    quickAccess: 'Quick access account',
    roles: {
      admin: 'Administrator',
      staff: 'Staff',
    },
    states: {
      enabled: 'Enabled',
      disabled: 'Disabled',
    },
    actions: {
      saveRole: 'Save role',
      enable: 'Enable',
      disable: 'Disable',
      deletePermanently: 'Delete permanently',
      updating: 'Updating…',
      deleting: 'Deleting…',
    },
    errors: {
      updateFailed: 'The account could not be updated.',
      lastEnabledAdmin: 'Keep at least one administrator account enabled.',
      notFound: 'The account no longer exists.',
      invalidInput: 'Check the account details and try again.',
      deletionNotFound: 'The account you tried to delete no longer exists.',
      deletionConflict:
        'We couldn’t delete the account. It may be linked to other records or be the last enabled administrator account.',
      deletionFailed: 'The account could not be deleted. Try again.',
    },
  },
} satisfies Record<AppLanguage, AccountsTranslations>;
