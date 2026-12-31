import type { AppLanguage } from '../../core/i18n/app-language';

interface PracticeWelcomeCopy {
  welcome: {
    title: string;
    story: readonly string[];
    invitation: string;
    introduction: string;
    exampleData: string;
    work: string;
    demoWork: string;
    start: string;
    decline: string;
    demoDecline: string;
    later: string;
  };
  preparing: { title: string; message: string };
  resume: { title: string; message: string };
  expired: { title: string; message: string };
  exit: { title: string; message: string; demoMessage: string; help: string; unavailable: string };
  restart: { title: string; message: string };
  section: { title: string; message: string; finished: string };
  capacity: { title: string; message: string };
  restricted: { title: string; message: string };
  error: { title: string; message: string };
  actions: {
    resume: string;
    resumePractice: string;
    restart: string;
    leave: string;
    stay: string;
    retry: string;
    continueAlone: string;
    save: string;
    back: string;
    return: string;
    demoReturn: string;
    next: string;
  };
}

export const PRACTICE_WELCOME_COPY: Record<AppLanguage, PracticeWelcomeCopy> = {
  es: {
    welcome: {
      title: 'Te damos la bienvenida a CatWorld',
      story: [
        'Pensamos CatWorld para acompañarte en el día a día de tu guardería felina.',
        'Hay gatos que recibís por primera vez y otros que ya conocés desde hace años. Algunos llegan y enseguida se sienten como en casa. Otros necesitan un poquito más de tiempo, paciencia y cariño para entrar en confianza.',
        'Con el tiempo, vas conociendo las costumbres de cada uno, qué les gusta, qué necesitan y hasta cuál es su rincón favorito para dormir.',
        'Pero entre una estadía y la siguiente pueden pasar meses. Y cuando una familia vuelve a escribirte, siempre viene bien tener a mano lo que te contó en su momento y todo aquello que aprendiste cuidando a su gato.',
        'A eso se suma la organización de cada día. Quién llega mañana, a quién vienen a buscar esta tarde, qué tenés que preparar para el fin de semana o si todavía tenés lugar para recibir a alguien más durante las vacaciones.',
        'Creamos CatWorld para que puedas reunir toda esa información en un mismo lugar, organizarte con tranquilidad y dedicar más tiempo a disfrutar de lo que hacés.',
      ],
      invitation: '¿Cómo querés empezar?',
      introduction: 'Con el tutorial vas a aprender a usar CatWorld paso a paso y a tu ritmo.',
      exampleData: 'Vas a practicar con datos de ejemplo.',
      work: 'Si preferís, también podés entrar directamente a tu guardería y empezar a trabajar con datos reales.',
      demoWork:
        'Si preferís, podés explorar por tu cuenta los datos compartidos de la demostración.',
      start: 'Iniciar tutorial',
      decline: 'Entrar a mi guardería',
      demoDecline: 'Explorar la demo compartida',
      later: 'También podés iniciar la práctica más adelante desde Ayuda.',
    },
    preparing: {
      title: 'Modo práctica',
      message:
        'Por favor, esperá mientras preparamos los datos de práctica. El tutorial sigue automáticamente.',
    },
    resume: {
      title: '¿Seguimos con la práctica?',
      message: 'Podés seguir con la actividad que te quedó pendiente.',
    },
    expired: {
      title: 'Tu sesión de práctica terminó',
      message:
        'Si retomás la práctica, vamos a preparar de nuevo los datos de ejemplo y recuperar tu avance.',
    },
    restart: {
      title: '¿Querés volver a empezar?',
      message: 'Si empezás de nuevo, se reemplazará el avance que guardamos en esta práctica.',
    },
    section: {
      title: 'Terminaste esta práctica',
      message: 'Podés volver a lo que estabas haciendo o seguir con el resto del tutorial.',
      finished: 'Podés volver a practicar esta tarea desde Ayuda cuando quieras.',
    },
    exit: {
      title: '¿Querés dejar la práctica por ahora?',
      message: 'Vas a volver a trabajar con los datos de tu guardería.',
      demoMessage: 'Vas a volver a los datos compartidos de la demo.',
      help: 'Podés retomar la actividad desde Ayuda en este navegador. Cuando vuelvas, prepararemos otra vez los datos de ejemplo.',
      unavailable:
        'Este navegador no pudo guardar tu avance. Podés retomar desde Ayuda mientras mantengas abierta esta página.',
    },
    capacity: {
      title: 'La práctica está ocupada',
      message:
        'En este momento todos los espacios de práctica están en uso. Podés volver a intentar o usar CatWorld por tu cuenta.',
    },
    restricted: {
      title: 'Esta práctica no está disponible para tu cuenta',
      message: 'Este ejercicio requiere permisos de administrador.',
    },
    error: {
      title: 'No pudimos preparar la práctica',
      message:
        'Podés volver a intentar ahora o encontrar el tutorial más tarde en el menú de Ayuda.',
    },
    actions: {
      resume: 'Continuar tutorial',
      resumePractice: 'Continuar la práctica',
      restart: 'Volver a empezar',
      leave: 'Salir de la práctica',
      stay: 'Seguir practicando',
      save: 'Guardar y salir',
      back: 'Volver',
      return: 'Volver a mi trabajo',
      demoReturn: 'Volver a la demo',
      next: 'Seguir',
      retry: 'Volver a intentar',
      continueAlone: 'Continuar por mi cuenta',
    },
  },
  en: {
    welcome: {
      title: 'Welcome to CatWorld',
      story: [
        'We designed CatWorld to help you with the day-to-day running of your cattery.',
        'Some cats are staying with you for the first time. Others you’ve known for years. Some feel at home the moment they arrive. Others need a little more time, patience and affection to settle in.',
        'Over time, you get to know each cat’s habits, what they like, what they need and even their favourite spot for a nap.',
        'But months can go by between stays. When a family gets in touch again, it helps to have their notes handy, along with everything you learned while caring for their cat.',
        'Then there’s the day ahead. Who’s arriving tomorrow? Who’s going home this afternoon? What do you need to get ready for the weekend? Do you still have room for another cat over the holidays?',
        'We created CatWorld to bring all that information together in one place, so you can plan with confidence and spend more time enjoying what you do.',
      ],
      invitation: 'How would you like to start?',
      introduction: 'The tutorial will guide you through CatWorld step by step, at your own pace.',
      exampleData: 'You’ll practise with sample data.',
      work: 'If you prefer, you can go straight to your cattery and start working with real data.',
      demoWork: 'If you prefer, you can explore the shared demo data on your own.',
      start: 'Start tutorial',
      decline: 'Go to my cattery',
      demoDecline: 'Explore the shared demo',
      later: 'You can also start guided practice later from Help.',
    },
    preparing: {
      title: 'Practice mode',
      message:
        'Please wait while we prepare your practice data. The tutorial will continue automatically.',
    },
    resume: {
      title: 'Ready to pick up where you left off?',
      message: 'You can go back to the activity you were working on.',
    },
    expired: {
      title: 'Your practice session ended',
      message:
        'If you resume your practice, we’ll prepare the sample data again and restore your progress.',
    },
    restart: {
      title: 'Start again?',
      message: 'Starting over will replace your saved progress for this practice.',
    },
    section: {
      title: 'You’ve finished this practice',
      message: 'You can return to your work or carry on with the rest of the tutorial.',
      finished: 'You can practise this task again from Help at any time.',
    },
    exit: {
      title: 'Leave practice for now?',
      message: 'You’ll go back to working with your boarding records.',
      demoMessage: 'You’ll return to the shared demo data.',
      help: 'You can resume this activity from Help in this browser. We’ll prepare the sample data again when you return.',
      unavailable:
        'This browser couldn’t save your progress. You can resume from Help while this page stays open.',
    },
    capacity: {
      title: 'Practice is busy right now',
      message:
        'All practice spaces are currently in use. You can try again or use CatWorld on your own.',
    },
    restricted: {
      title: 'This practice is unavailable for your account',
      message: 'This exercise requires administrator permissions.',
    },
    error: {
      title: 'We couldn’t prepare your practice',
      message: 'You can try again now or find the tutorial later in the Help menu.',
    },
    actions: {
      resume: 'Continue tutorial',
      resumePractice: 'Continue practice',
      restart: 'Start again',
      leave: 'Leave practice',
      stay: 'Keep practising',
      save: 'Save and leave',
      back: 'Go back',
      return: 'Return to work',
      demoReturn: 'Return to the demo',
      next: 'Continue',
      retry: 'Try again',
      continueAlone: 'Continue on my own',
    },
  },
};
