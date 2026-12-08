// Sample rows so the company portal is not empty on first use. They follow the
// sample business in the schema document, plus a few made-up trips. All names
// and numbers are dummy values. Dates are set relative to today so that the
// "active" and "expiring" views have something to show.
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const at = (offset, time) => `${day(offset)}T${time}`;

export const sampleData = () => ({
  company: [
    { company_id: 1, company_code: "GLOBEX", company_name: "GlobeExpress", legal_name: null, tax_number: null, pan_number: null, cin_number: null, address_line1: null, address_line2: null, city: "Chennai", state: "Tamil Nadu", state_code: "33", pincode: null, phone: null, email: null, website: null, is_active: true },
  ],
  branch: [
    { branch_id: 1, branch_code: "CHN", branch_name: "Chennai Head Office", is_head_office: true, tax_number: null, address_line1: null, address_line2: null, city: "Chennai", district: "Chennai", state: "Tamil Nadu", state_code: "33", pincode: "600001", phone: null, email: null, manager_name: "R. Suresh", is_active: true },
    { branch_id: 2, branch_code: "MDU", branch_name: "Madurai Branch", is_head_office: false, tax_number: null, address_line1: null, address_line2: null, city: "Madurai", district: "Madurai", state: "Tamil Nadu", state_code: "33", pincode: "625001", phone: null, email: null, manager_name: "K. Priya", is_active: true },
  ],
  employee: [
    { employee_id: 1, employee_code: "E001", full_name: "R. Suresh", gender: "MALE", date_of_birth: null, mobile_number: "9840100001", email: null, branch_id: 1, employment_type: "PERMANENT", date_of_joining: "2018-06-01", date_of_exit: null, pan_number: null, bank_name: null, bank_account_no: null, bank_ifsc: null, emergency_contact: null, address: null, is_active: true },
    { employee_id: 2, employee_code: "E004", full_name: "K. Priya", gender: "FEMALE", date_of_birth: null, mobile_number: "9840100004", email: null, branch_id: 2, employment_type: "PERMANENT", date_of_joining: "2019-03-01", date_of_exit: null, pan_number: null, bank_name: null, bank_account_no: null, bank_ifsc: null, emergency_contact: null, address: null, is_active: true },
    { employee_id: 3, employee_code: "E005", full_name: "P. Murugan", gender: "MALE", date_of_birth: null, mobile_number: "9840100005", email: null, branch_id: 1, employment_type: "PERMANENT", date_of_joining: "2020-09-01", date_of_exit: null, pan_number: null, bank_name: null, bank_account_no: null, bank_ifsc: null, emergency_contact: null, address: null, is_active: true },
    { employee_id: 4, employee_code: "E006", full_name: "A. Selvam", gender: "MALE", date_of_birth: null, mobile_number: "9840100006", email: null, branch_id: 1, employment_type: "PERMANENT", date_of_joining: "2020-02-01", date_of_exit: null, pan_number: null, bank_name: null, bank_account_no: null, bank_ifsc: null, emergency_contact: null, address: null, is_active: true },
  ],
  party: [
    { party_id: 1, party_code: "C0001", party_type: "CUSTOMER", party_name: "Kumar Stores", contact_person: "Kumar", mobile_number: "9840012345", alt_mobile_number: null, email: null, tax_number: "33AAKFK5678L1Z2", pan_number: null, tax_registration: "REGULAR", credit_limit: 100000, credit_days: 30, home_branch_id: 1, is_active: true },
    { party_id: 2, party_code: "S0001", party_type: "SUPPLIER", party_name: "ABC Wholesale Pvt Ltd", contact_person: null, mobile_number: "9876543210", alt_mobile_number: null, email: null, tax_number: "33AACCA4321M1Z9", pan_number: null, tax_registration: "REGULAR", credit_limit: 0, credit_days: 45, home_branch_id: 1, is_active: true },
    { party_id: 3, party_code: "S0002", party_type: "SUPPLIER", party_name: "XYZ Chemicals", contact_person: null, mobile_number: "9900112233", alt_mobile_number: null, email: null, tax_number: "29AAFCX9876N1Z4", pan_number: null, tax_registration: "REGULAR", credit_limit: 0, credit_days: 30, home_branch_id: 1, is_active: true },
  ],
  party_address: [
    { address_id: 1, party_id: 1, address_type: "BILLING", address_line1: "12, Market Road", address_line2: null, area: null, city: "Chennai", district: null, state: "Tamil Nadu", state_code: "33", pincode: "600001", is_default: true },
    { address_id: 2, party_id: 1, address_type: "SHIPPING", address_line1: "Godown 4, SIDCO Estate", address_line2: null, area: null, city: "Chennai", district: null, state: "Tamil Nadu", state_code: "33", pincode: "600098", is_default: false },
    { address_id: 3, party_id: 2, address_type: "BILLING", address_line1: "45, Industrial Area", address_line2: null, area: null, city: "Chennai", district: null, state: "Tamil Nadu", state_code: "33", pincode: "600032", is_default: true },
    { address_id: 5, party_id: 1, address_type: "SHIPPING", address_line1: "Plot 22, Bommasandra Industrial Area", address_line2: null, area: null, city: "Bengaluru", district: null, state: "Karnataka", state_code: "29", pincode: "560099", is_default: false },
    { address_id: 4, party_id: 3, address_type: "BILLING", address_line1: "8, Peenya 2nd Stage", address_line2: null, area: null, city: "Bengaluru", district: null, state: "Karnataka", state_code: "29", pincode: "560058", is_default: true },
  ],
  transporter: [
    { transporter_id: 1, transporter_name: "Sri Murugan Transports", tax_number: "33AAGFS4455K1Z7", contact_person: "S. Raja", mobile_number: "9443012345", address: "Omalur Road, Salem", party_id: null, is_active: true },
  ],
  vehicle: [
    { vehicle_id: 1, vehicle_number: "TN-09-AB-1234", vehicle_type: "TRUCK", make_model: "Tata LPT 1109", ownership: "OWN", transporter_id: null, home_branch_id: 1, capacity_kg: 7000, chassis_number: null, engine_number: null, fuel_type: "DIESEL", is_active: true },
    { vehicle_id: 2, vehicle_number: "TN-58-CD-5678", vehicle_type: "TRUCK", make_model: "Ashok Leyland 1616", ownership: "HIRED", transporter_id: 1, home_branch_id: null, capacity_kg: 9000, chassis_number: null, engine_number: null, fuel_type: "DIESEL", is_active: true },
    { vehicle_id: 3, vehicle_number: "TN-09-CX-4410", vehicle_type: "TRAILER", make_model: "Scania R500", ownership: "OWN", transporter_id: null, home_branch_id: 1, capacity_kg: 25000, chassis_number: null, engine_number: null, fuel_type: "DIESEL", is_active: true },
  ],
  vehicle_document: [
    { vehicle_doc_id: 1, vehicle_id: 1, doc_type: "RC", doc_number: "TN09AB1234-RC", issued_by: "RTO Chennai (South)", issue_date: "2021-03-15", expiry_date: "2036-03-14", premium_amount: null, reminder_days: 30 },
    { vehicle_doc_id: 2, vehicle_id: 1, doc_type: "INSURANCE", doc_number: "3112/45678912/000", issued_by: "New India Assurance", issue_date: "2026-04-01", expiry_date: "2027-03-31", premium_amount: 38500, reminder_days: 30 },
    { vehicle_doc_id: 3, vehicle_id: 1, doc_type: "FITNESS", doc_number: "FC-TN09-2025-7781", issued_by: "RTO Chennai (South)", issue_date: "2025-03-15", expiry_date: "2027-03-14", premium_amount: null, reminder_days: 30 },
    { vehicle_doc_id: 4, vehicle_id: 1, doc_type: "PERMIT", doc_number: "NP-TN-2024-002211", issued_by: "Transport Dept (National Permit)", issue_date: "2024-05-01", expiry_date: "2029-04-30", premium_amount: null, reminder_days: 30 },
    { vehicle_doc_id: 5, vehicle_id: 1, doc_type: "PUC", doc_number: "PUC-TN09-889123", issued_by: "Authorised PUC centre", issue_date: day(-170), expiry_date: day(12), premium_amount: null, reminder_days: 30 },
    { vehicle_doc_id: 6, vehicle_id: 2, doc_type: "INSURANCE", doc_number: "OG-26-1901-1802-00012345", issued_by: "ICICI Lombard", issue_date: day(-340), expiry_date: day(25), premium_amount: null, reminder_days: 30 },
  ],
  driver: [
    { driver_id: 1, driver_name: "P. Murugan", mobile_number: "9884055667", employee_id: 3, transporter_id: null, license_number: "TN0920150012345", license_class: "HGMV", license_issue_date: "2015-08-20", license_expiry: "2035-08-19", address: null, is_active: true },
    { driver_id: 2, driver_name: "R. Kannan", mobile_number: "9443098765", employee_id: null, transporter_id: 1, license_number: "TN5820180067890", license_class: "HGMV", license_issue_date: "2018-12-16", license_expiry: day(8), address: null, is_active: true },
  ],
  shipment: [
    { shipment_id: 1, shipment_no: "CHN/SH/26-27/0001", shipment_date: day(-30), shipment_type: "CUSTOMER_DELIVERY", branch_id: 1, from_party_id: null, from_address_id: null, to_party_id: 1, to_address_id: 2, vehicle_id: 1, driver_id: 1, transporter_id: null, lr_number: null, eway_bill_no: null, eway_bill_date: null, total_packages: 25, total_weight_kg: 546, freight_amount: 0, freight_paid_by: "COMPANY", odometer_start: 45210, odometer_end: 45238, dispatched_at: at(-30, "15:00"), expected_at: null, delivered_at: at(-30, "17:40"), received_by_name: "Kumar (owner)", goods_description: "Rice and oil", required_vehicle_type: "TRUCK", distance_km: 28, source: "STAFF", status: "DELIVERED", remarks: null },
    { shipment_id: 2, shipment_no: "CHN/SH/26-27/0002", shipment_date: day(-12), shipment_type: "SUPPLIER_PICKUP", branch_id: 1, from_party_id: 2, from_address_id: 3, to_party_id: null, to_address_id: null, vehicle_id: 2, driver_id: 2, transporter_id: 1, lr_number: "SMT/LR/2231", eway_bill_no: null, eway_bill_date: null, total_packages: 4, total_weight_kg: 37, freight_amount: 1200, freight_paid_by: "COMPANY", odometer_start: null, odometer_end: null, dispatched_at: at(-12, "20:30"), expected_at: null, delivered_at: at(-11, "06:30"), received_by_name: "K. Priya", goods_description: "Edible oil", required_vehicle_type: "TRUCK", distance_km: 462, source: "STAFF", status: "DELIVERED", remarks: null },
    { shipment_id: 3, shipment_no: "CHN/SH/26-27/0003", shipment_date: day(-9), shipment_type: "DIRECT_DELIVERY", branch_id: 1, from_party_id: 2, from_address_id: 3, to_party_id: 1, to_address_id: 2, vehicle_id: null, driver_id: null, transporter_id: null, lr_number: "ABC/LR/5521", eway_bill_no: "341256789012", eway_bill_date: day(-9), total_packages: 50, total_weight_kg: 1250, freight_amount: 0, freight_paid_by: "SUPPLIER", odometer_start: null, odometer_end: null, dispatched_at: at(-9, "09:30"), expected_at: null, delivered_at: at(-9, "12:10"), received_by_name: "Kumar (owner)", goods_description: "Rice bags", required_vehicle_type: "TRUCK", distance_km: 14, source: "STAFF", status: "DELIVERED", remarks: "Supplier's own truck" },
    { shipment_id: 4, shipment_no: "CHN/SH/26-27/0004", shipment_date: day(-1), shipment_type: "SUPPLIER_PICKUP", branch_id: 1, from_party_id: 3, from_address_id: 4, to_party_id: null, to_address_id: null, vehicle_id: 3, driver_id: 1, transporter_id: null, lr_number: "GE/LR/0104", eway_bill_no: "341256789044", eway_bill_date: day(-1), total_packages: 120, total_weight_kg: 18400, freight_amount: 38000, freight_paid_by: "COMPANY", odometer_start: 88120, odometer_end: null, dispatched_at: at(-1, "18:15"), expected_at: at(0, "20:00"), delivered_at: null, received_by_name: null, goods_description: "Detergent drums", required_vehicle_type: "TRAILER", distance_km: 346, source: "STAFF", status: "IN_TRANSIT", remarks: null },
    { shipment_id: 5, shipment_no: "CHN/SH/26-27/0005", shipment_date: day(0), shipment_type: "CUSTOMER_DELIVERY", branch_id: 1, from_party_id: null, from_address_id: null, to_party_id: 1, to_address_id: 2, vehicle_id: 2, driver_id: 2, transporter_id: 1, lr_number: "SMT/LR/2260", eway_bill_no: null, eway_bill_date: null, total_packages: 60, total_weight_kg: 4200, freight_amount: 6500, freight_paid_by: "CUSTOMER", odometer_start: null, odometer_end: null, dispatched_at: null, expected_at: at(1, "11:00"), delivered_at: null, received_by_name: null, goods_description: "Rice bags", required_vehicle_type: "TRUCK", distance_km: null, source: "STAFF", status: "LOADING", remarks: null },
    { shipment_id: 6, shipment_no: "CHN/SH/26-27/0006", shipment_date: day(2), shipment_type: "CUSTOMER_DELIVERY", branch_id: 1, from_party_id: 1, from_address_id: 2, to_party_id: 1, to_address_id: 5, vehicle_id: null, driver_id: null, transporter_id: null, lr_number: null, eway_bill_no: null, eway_bill_date: null, total_packages: null, total_weight_kg: 5200, freight_amount: 4800, freight_paid_by: "CUSTOMER", odometer_start: null, odometer_end: null, dispatched_at: null, expected_at: at(2, "16:00"), delivered_at: null, received_by_name: null, goods_description: "Steel racks", required_vehicle_type: "TRUCK", distance_km: null, source: "CUSTOMER", status: "PLANNED", remarks: null },
  ],
  shipment_event: [
    { event_id: 1, shipment_id: 4, event_type: "LOADING_DONE", event_time: at(-1, "17:40"), location: "XYZ Chemicals, Peenya", done_by_id: 4, loader_count: 6, loading_charges: 1800, remarks: null },
    { event_id: 2, shipment_id: 4, event_type: "DISPATCHED", event_time: at(-1, "18:15"), location: "Bengaluru", done_by_id: null, loader_count: null, loading_charges: 0, remarks: null },
    { event_id: 3, shipment_id: 4, event_type: "CHECKPOINT", event_time: at(0, "06:10"), location: "Krishnagiri toll", done_by_id: null, loader_count: null, loading_charges: 0, remarks: null },
    { event_id: 4, shipment_id: 5, event_type: "LOADING_STARTED", event_time: at(0, "09:30"), location: "Chennai Head Office", done_by_id: 4, loader_count: 4, loading_charges: 0, remarks: null },
  ],
  quote_request: [
    { quote_request_id: 1, company_name: "Kovai Textiles", contact_name: "S. Anand", mobile_number: "9843011223", email: null, pickup_location: "Coimbatore", delivery_location: "Mumbai", service_type: "FULL_TRUCKLOAD", cargo_description: "Yarn and fabric", weight_tonnes: 12, pickup_date: day(4), source: "WEBSITE", status: "NEW", quoted_amount: null, assigned_to_id: null, shipment_id: null, remarks: null },
    { quote_request_id: 2, company_name: "Deccan Cements", contact_name: "V. Rao", mobile_number: "9848022334", email: null, pickup_location: "Hyderabad", delivery_location: "Chennai", service_type: "FULL_TRUCKLOAD", cargo_description: "Cement bags", weight_tonnes: 25, pickup_date: day(3), source: "PHONE", status: "QUOTED", quoted_amount: 52000, assigned_to_id: 1, shipment_id: null, remarks: "Wants a weekly lane if the rate works." },
  ],
  // Sample staff logins. Sign in with any of these emails; the password is only checked for length.
  app_user: [
    { user_id: 1, full_name: "Admin", username: "admin", email: "admin@globeexpress.example", mobile_number: null, employee_id: null, default_branch_id: 1, role: "ADMIN", pages: [], is_active: true },
    { user_id: 2, full_name: "R. Suresh", username: "suresh", email: "trips@globeexpress.example", mobile_number: "9840100001", employee_id: 1, default_branch_id: 1, role: "TRIP_MANAGER", pages: ["quote_request", "shipment", "shipment_event", "party", "party_address"], is_active: true },
    { user_id: 3, full_name: "A. Selvam", username: "selvam", email: "captains@globeexpress.example", mobile_number: "9840100006", employee_id: 4, default_branch_id: 1, role: "CAPTAIN_MANAGER", pages: ["driver", "vehicle", "vehicle_document", "employee"], is_active: true },
    { user_id: 5, full_name: "M. Lakshmi", username: "lakshmi", email: "accounts@globeexpress.example", mobile_number: "9840100007", employee_id: null, default_branch_id: 1, role: "ACCOUNTANT", pages: ["fin_overview", "sales_order", "sales_invoice", "payment_receipt", "receivables", "payment_voucher", "ledger", "party", "party_address"], is_active: true },
    { user_id: 4, full_name: "K. Priya", username: "priya", email: "fleet@globeexpress.example", mobile_number: "9840100004", employee_id: 2, default_branch_id: 2, role: "FLEET_MANAGER", pages: ["transporter", "vehicle", "vehicle_document", "driver"], is_active: true },
  ],
});
