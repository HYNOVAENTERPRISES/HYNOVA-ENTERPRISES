import { calculateTechnicianProjectPricing } from '../functions/shared/hytech-pricing';
const cases=[
 {name:'Associate 8h',input:{hourlyRateKes:450,approvedHours:8,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:3600,platformFeeKes:900,customerTotalKes:4500}},
 {name:'Professional 8h',input:{hourlyRateKes:650,approvedHours:8,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:5200,platformFeeKes:1300,customerTotalKes:6500}},
 {name:'Specialist 8h',input:{hourlyRateKes:850,approvedHours:8,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:6800,platformFeeKes:1700,customerTotalKes:8500}},
 {name:'Minimum platform fee',input:{hourlyRateKes:650,approvedHours:2,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:1300,platformFeeKes:750,customerTotalKes:2050}},
 {name:'Approved additional hours',input:{hourlyRateKes:650,approvedHours:8,additionalApprovedHours:2,customerVariationApproved:true,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:6500,platformFeeKes:1625,customerTotalKes:8125}},
 {name:'Unapproved additional hours ignored',input:{hourlyRateKes:650,approvedHours:8,additionalApprovedHours:2,customerVariationApproved:false,platformMarkupBps:2500,minimumPlatformFeeKes:750},expected:{technicianLabourKes:5200,platformFeeKes:1300,customerTotalKes:6500}},
 {name:'Reimbursements excluded from markup',input:{hourlyRateKes:650,approvedHours:8,platformMarkupBps:2500,minimumPlatformFeeKes:750,transportKes:800,materialsKes:500},expected:{technicianLabourKes:5200,platformFeeKes:1300,customerTotalKes:7800}}
];
for(const test of cases){const result=calculateTechnicianProjectPricing(test.input);for(const [key,value] of Object.entries(test.expected)){if((result as any)[key]!==value)throw new Error(test.name+' '+key+': expected '+value+', got '+(result as any)[key]);}}
let rejected=false;try{calculateTechnicianProjectPricing({hourlyRateKes:650,approvedHours:8,additionalApprovedHours:2,customerVariationApproved:false,platformMarkupBps:2500,minimumPlatformFeeKes:750});}catch{rejected=false;}
console.log('HYTECH pricing checks passed: '+cases.length+' cases.');
