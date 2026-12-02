// Common UK merchants for one-tap starter rules. Matching is complete-word and
// case/punctuation-insensitive (see merchantMatches). Built-in tag IDs:
// tag-2 Groceries, tag-3 Transport, tag-4 Bills, tag-5 Eating out, tag-6 Shopping.
// Entries with `tagName` use (or create) a custom tag of that name.
export type StarterRule={merchant:string;tagId?:string;tagName?:string};
const group=(tagId:string,merchants:string[])=>merchants.map(merchant=>({merchant,tagId}));
export const starterRules:StarterRule[]=[
 ...group('tag-2',['Tesco','Sainsburys',"Sainsbury's",'Asda','Morrisons','Aldi','Lidl','Co-op','Waitrose','Iceland','Ocado','Farmfoods']),
 ...group('tag-3',['TfL','Transport for London','Trainline','Uber','Shell','Esso','National Rail']),
 ...group('tag-5',['Deliveroo','Just Eat','Uber Eats','McDonalds',"McDonald's",'Greggs','Costa','Starbucks','KFC','Nandos','Pret']),
 ...group('tag-4',['Council Tax','British Gas','Octopus Energy','EDF','Thames Water','Vodafone','Virgin Media','TV Licence','Sky Digital']),
 ...group('tag-6',['Amazon','Argos','eBay','Primark','Boots']),
 ...['Netflix','Spotify','Disney Plus'].map(merchant=>({merchant,tagName:'Entertainment'})),
];
