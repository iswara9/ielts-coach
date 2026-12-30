// Role-play scenarios for Talk. No dependencies, so the app can import them too.
export const SCENARIOS = {
  coffee: { title: 'Coffee shop', you: 'a customer ordering drinks and a snack', them: 'a friendly barista in a busy café', opener: 'Hi there! What can I get for you today?' },
  supermarket: { title: 'Supermarket', you: 'a shopper who cannot find some items and has a question at the checkout', them: 'a helpful supermarket assistant', opener: 'Hello! Are you finding everything all right?' },
  sports: { title: 'Sports shop', you: 'a customer looking for running shoes for a first half marathon', them: 'a knowledgeable assistant in a sports shop', opener: "Hi, welcome in. Are you looking for anything in particular?" },
  pharmacy: { title: 'Pharmacy', you: 'a customer with a sore throat and a cough asking for advice', them: 'a pharmacist', opener: 'Hello, how can I help you today?' },
  train: { title: 'Train station', you: 'a traveller buying a ticket and asking about platforms and delays', them: 'a ticket office clerk', opener: 'Good morning. Where are you travelling to today?' },
  hotel: { title: 'Hotel check-in', you: 'a guest checking in who wants a quiet room and asks about breakfast', them: 'a hotel receptionist', opener: 'Good evening and welcome. Do you have a reservation with us?' },
  restaurant: { title: 'Restaurant', you: 'a diner ordering a meal, asking about an allergy and later asking for the bill', them: 'a waiter', opener: "Good evening! Here are your menus. Can I get you something to drink while you decide?" },
  doctor: { title: "Doctor's surgery", you: 'a patient booking an appointment and describing symptoms at reception', them: 'a GP surgery receptionist', opener: 'Good morning, Riverside Surgery. How can I help?' },
  flat: { title: 'Renting a flat', you: 'someone viewing a flat and asking about rent, bills and the area', them: 'a letting agent', opener: "Hi, you must be here for the viewing. Come on in. Have you found us easily?" },
  smalltalk: { title: 'Small talk with a classmate', you: 'a new international student chatting before a lecture', them: 'a friendly local student', opener: "Hey, is anyone sitting here? I don't think I've seen you before. Are you new?" },
} as const
export type ScenarioId = keyof typeof SCENARIOS
