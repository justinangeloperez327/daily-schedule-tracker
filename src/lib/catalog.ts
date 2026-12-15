export type CatalogKind = "projects" | "clients" | "employees" | "equipments";

export type Client = {
  id: string;
  name: string;
  projectCount: number;
};

export type Project = {
  id: string;
  soNo: string;
  jobNo: string | null;
  rev: string;
  clientName: string;
  clientId: string | null;
  mainCategory: string;
  subCategory: string;
  name: string;
  descriptions: string;
  contractValue: string;
  paymentTerms: string;
  status: string;
  projectInCharge: string;
};

export type Employee = {
  id: string;
  employeeCode: string | null;
  name: string;
  designation: string;
  location: string;
  category: string;
  joiningDate: string;
  status: string;
  remarks: string;
};

export type Equipment = {
  id: string;
  fleet: string;
  description: string;
  ratePerDay: string | null;
  ratePerHour: string | null;
  registrationNo: string | null;
  vehicleType: string;
  vehicleDetails: string;
  limit: string;
  modelYear: string;
  remarks: string;
};
