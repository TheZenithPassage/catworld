import { AppLanguage } from '../app-language';

export interface DeletionTranslations {
  actions: {
    deletePermanently: string;
    deleting: string;
  };
  confirmation: {
    title: string;
    descriptionPrefix: string;
    descriptionSuffix: string;
    actions: {
      cancel: string;
      deletePermanently: string;
    };
  };
  errors: {
    forbidden: string;
    notFound: string;
    conflict: string;
    generic: string;
  };
}

export const DELETION_TRANSLATIONS = {
  es: {
    actions: {
      deletePermanently: 'Eliminar de forma permanente',
      deleting: 'Eliminando…',
    },
    confirmation: {
      title: 'Eliminar de forma permanente',
      descriptionPrefix: 'Vas a eliminar',
      descriptionSuffix: 'Una vez eliminado, no se puede recuperar.',
      actions: {
        cancel: 'Cancelar',
        deletePermanently: 'Eliminar de forma permanente',
      },
    },
    errors: {
      forbidden: 'Ya no tenés permiso para eliminar este registro.',
      notFound: 'Este registro ya no existe.',
      conflict: 'Este registro está vinculado a otros datos y no se puede eliminar.',
      generic: 'No se pudo eliminar el registro. Intentá de nuevo.',
    },
  },
  en: {
    actions: {
      deletePermanently: 'Delete permanently',
      deleting: 'Deleting…',
    },
    confirmation: {
      title: 'Delete permanently',
      descriptionPrefix: 'You’re about to delete',
      descriptionSuffix: 'You can’t recover it after deleting it.',
      actions: {
        cancel: 'Cancel',
        deletePermanently: 'Delete permanently',
      },
    },
    errors: {
      forbidden: 'You no longer have permission to delete this record.',
      notFound: 'This record no longer exists.',
      conflict: 'This record is linked to other information and can’t be deleted.',
      generic: 'The record could not be deleted. Try again.',
    },
  },
} satisfies Record<AppLanguage, DeletionTranslations>;
