import { AppLanguage } from '../app-language';

export interface DashboardTranslations {
  title: string;
  links: {
    arrivals: {
      title: string;
      description: string;
    };
    stays: {
      title: string;
      description: string;
    };
    calendar: {
      title: string;
      description: string;
    };
    operationsTasks: {
      title: string;
      description: string;
    };
    cats: {
      title: string;
      description: string;
    };
    owners: {
      title: string;
      description: string;
    };
    vets: {
      title: string;
      description: string;
    };
  };
  quickActions: {
    title: string;
    createStay: string;
    createOwner: string;
    createCat: string;
    createVet: string;
  };
}

export const DASHBOARD_TRANSLATIONS = {
  es: {
    title: 'Panel de administración',
    links: {
      arrivals: {
        title: 'Próximas estadías',
        description: 'Revisá las fichas y vacunas para las próximas llegadas.',
      },
      stays: {
        title: 'Estadías',
        description: 'Buscá una reserva y consultá su estado.',
      },
      calendar: {
        title: 'Calendario',
        description: 'Mirá quién llega, quién sale y quién se queda cada día.',
      },
      operationsTasks: {
        title: 'Pendientes internos',
        description: 'Anotá lo que falta hacer y marcá lo que ya resolviste.',
      },
      cats: {
        title: 'Gatos',
        description: 'Consultá fichas, cuidados y vacunas.',
      },
      owners: {
        title: 'Dueños',
        description: 'Buscá datos de contacto y los gatos de cada dueño.',
      },
      vets: {
        title: 'Veterinarios',
        description: 'Buscá teléfonos y direcciones de veterinarios.',
      },
    },
    quickActions: {
      title: 'Acciones rápidas',
      createStay: 'Crear estadía',
      createOwner: 'Crear dueño',
      createCat: 'Crear gato',
      createVet: 'Crear veterinario',
    },
  },
  en: {
    title: 'Dashboard',
    links: {
      arrivals: {
        title: 'Upcoming stays',
        description: 'Check profiles and vaccinations before upcoming arrivals.',
      },
      stays: {
        title: 'Stays',
        description: 'Find a booking and check its status.',
      },
      calendar: {
        title: 'Calendar',
        description: 'See which cats are arriving, leaving or staying each day.',
      },
      operationsTasks: {
        title: 'Internal tasks',
        description: 'Note what needs doing and mark what’s done.',
      },
      cats: {
        title: 'Cats',
        description: 'Look up cat profiles, care details and vaccinations.',
      },
      owners: {
        title: 'Owners',
        description: 'Find an owner’s contact details and cats.',
      },
      vets: {
        title: 'Vets',
        description: 'Find vets’ phone numbers and addresses.',
      },
    },
    quickActions: {
      title: 'Quick actions',
      createStay: 'Create stay',
      createOwner: 'Create owner',
      createCat: 'Create cat',
      createVet: 'Create vet',
    },
  },
} satisfies Record<AppLanguage, DashboardTranslations>;
