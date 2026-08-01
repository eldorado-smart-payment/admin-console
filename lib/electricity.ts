export type ElectricityCategory = {
  id: string;
  name: string;
};

export const ELECTRICITY_CATEGORIES: ElectricityCategory[] = [
  { id: "BP-ABUJA", name: "AEDC" },
  { id: "BP-EKO", name: "EKEDC" },
  { id: "BP-IKEJA", name: "IKEDC" },
  { id: "BP-IBADAN", name: "IBEDC" },
  { id: "BP-ENUGU", name: "EEDC" },
  { id: "BP-PH", name: "PHED" },
  { id: "BP-JOS", name: "JEDC" },
  { id: "BP-KADUNA", name: "KEDC" },
  { id: "BP-KANO", name: "KEDCO" },
  { id: "BP-BENIN", name: "BEDC" },
  { id: "BP-YOLA", name: "YEDC" },
];

export const METER_PREFERENCES = [
  { id: "VT01", name: "Prepaid" },
  { id: "VT02", name: "Postpaid" },
] as const;
