const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => '₹' + Number(v || 0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const localDate = () => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); };
const n = v => Math.max(0,Number(v)||0);
const sum = (rows,field) => rows.reduce((a,x)=>a+Number(x[field]||0),0);
const csvCell = v => '"' + String(v ?? '').replace(/"/g,'""') + '"';

export async function renderFinanceModule(root,sb,{currentUserId}={}) {
  let income=[],expenses=[],payments=[],audit=[],tab='overview',month=localDate().slice(0,7),busy=false;
  const sources=['Meesho','Flipkart','Amazon','Website','Other'];
  const categories=['Raw Material','Packaging','Advertisement','Transportation','Labour & Salary','Electricity & Utilities','Machinery & Maintenance','Rent','Website & Software','Marketplace Charges','Other'];
  const monthRows = (rows,key) => rows.filter(x=>{if(!month)return true;const raw=String(x[key]||'');if(key==='payment_date'&&raw){const d=new Date(raw);const localMonth=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');return localMonth===month;}return raw.slice(0,7)===month;});
  const filteredIncome=()=>monthRows(income,'income_date');
  const filteredExpenses=()=>monthRows(expenses,'expense_date');
  const filteredPayments=()=>monthRows(payments,'payment_date');
  const platformCosts=rows=>sum(rows,'marketplace_fee')+sum(rows,'shipping_fee')+sum(rows,'other_charges');
  const expenseCost=x=>n(x.base_amount)+(x.itc_eligible?0:n(x.gst_amount));
  const totalExpenses=rows=>rows.reduce((s,x)=>s+expenseCost(x),0);
  const metrics=()=>{
    const inc=filteredIncome(),exp=filteredExpenses(),pay=filteredPayments();
    const direct=sum(pay,'amount_delta');
    const otherNet=sum(inc,'taxable_amount');
    const platform=platformCosts(inc);
    const expenseTotal=totalExpenses(exp)+platform;
    const incomeNet=direct+otherNet;
    const gstOut=sum(inc,'gst_amount'),gstIn=exp.filter(x=>x.itc_eligible).reduce((s,x)=>s+n(x.gst_amount),0);
    return {direct,otherNet,platform,expenseTotal,incomeNet,profit:incomeNet-expenseTotal,gross:direct+sum(inc,'gross_amount'),settled:direct+sum(inc,'amount_received'),pending:sum(inc,'pending_amount'),gstOut,gstIn,gstNet:gstOut-gstIn,expTotal:totalExpenses(exp),countIncome:inc.length+pay.length,countExpense:exp.length};
  };
  const load=async()=>{
    const [i,e,p,a]=await Promise.all([
      sb.from('oms_finance_income').select('*').order('income_date',{ascending:false}).limit(2000),
      sb.from('oms_expenses').select('*').order('expense_date',{ascending:false}).limit(2000),
      sb.from('oms_order_payments').select('id,order_id,order_no,customer,payment_date,amount_delta,payment_method,voucher_no').order('payment_date',{ascending:false}).limit(5000),
      sb.from('oms_finance_audit').select('id,table_name,record_id,action,changed_by,changed_at').order('changed_at',{ascending:false}).limit(100)
    ]);
    for(const r of [i,e,p,a]) if(r.error) throw r.error;
    income=i.data||[];expenses=e.data||[];payments=p.data||[];audit=a.data||[];
  };
  const stat=(label,value,sub='',tone='')=>'<div class="fin-stat '+tone+'"><span>'+label+'</span><strong>'+value+'</strong><small>'+sub+'</small></div>';
  const head=(title,sub,action='')=>'<div class="fin-head"><div><h2>'+title+'</h2><p>'+sub+'</p></div>'+action+'</div>';
  const table=(headers,rows,empty)=>'<div class="fin-table-wrap"><table class="fin-table"><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+(rows||'')+'</tbody></table>'+(rows?'':'<div class="fin-empty">'+empty+'</div>')+'</div>';
  const printVoucher=(type,x)=>{
    const isIncome=type==='income';
    const title=isIncome?'Income Receipt':'Expense Voucher';
    const date=isIncome?x.income_date:x.expense_date;
    const party=isIncome?(x.customer_name||x.source):(x.vendor_name||'—');
    const rows=isIncome?[
      ['Income Source',x.source],['Reference / Order No.',x.reference_no],['Invoice No.',x.invoice_no],
      ['Gross Amount',money(x.gross_amount)],['Discount / Refund',money(n(x.discount_amount)+n(x.refund_amount))],
      ['Taxable Amount',money(x.taxable_amount)],['GST',money(x.gst_amount)],['Platform / Shipping Charges',money(n(x.marketplace_fee)+n(x.shipping_fee)+n(x.other_charges))],
      ['Net Settlement',money(x.net_settlement_amount)],['Amount Received',money(x.amount_received)],['Pending',money(x.pending_amount)],['Payment Status',x.payment_status]
    ]:[
      ['Category',x.category],['Description',x.description],['Vendor',x.vendor_name],['Bill / Invoice No.',x.invoice_no],
      ['Taxable Amount',money(x.base_amount??x.amount)],['GST',money(x.gst_amount)],['Total Bill Amount',money(x.amount)],
      ['Amount Paid',money(x.paid_amount)],['Balance',money(Math.max(0,n(x.amount)-n(x.paid_amount)))],['Payment Status',x.payment_status],['Payment Mode',x.payment_mode]
    ];
    const w=window.open('','_blank','width=900,height=750');
    if(!w){alert('Please allow pop-ups to print the voucher.');return;}
    w.document.write('<!doctype html><html><head><title>'+title+' '+esc(x.voucher_no)+'</title><style>body{font:14px Arial,sans-serif;color:#203329;margin:32px}.brand{display:flex;justify-content:space-between;border-bottom:3px solid #176b45;padding-bottom:16px}.brand h1{margin:0;color:#176b45;font-size:25px}.brand small{color:#66756b}.meta{display:flex;justify-content:space-between;margin:22px 0}.meta div{line-height:1.8}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:11px;border:1px solid #dce5de;text-align:left}th{background:#f1f6f1;width:38%}.total{font-size:19px;font-weight:bold;text-align:right;margin-top:20px}.foot{margin-top:55px;display:flex;justify-content:space-between}.foot span{border-top:1px solid #777;padding-top:8px;width:180px;text-align:center}@media print{button{display:none}}</style></head><body><div class="brand"><div><h1>VERMI VEDA</h1><small>WISDOM OF NATURE, POWER OF SOIL</small></div><div><b>'+title+'</b><br><b>'+esc(x.voucher_no||'—')+'</b></div></div><div class="meta"><div><b>Date:</b> '+esc(date)+'<br><b>Party:</b> '+esc(party||'—')+'</div><div><b>Document Type:</b> '+title+'<br><b>Generated:</b> '+new Date().toLocaleString('en-IN')+'</div></div><table>'+rows.map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+esc(v??'—')+'</td></tr>').join('')+'</table><div class="foot"><span>Prepared By</span><span>Authorized Signature</span></div><script>window.onload=()=>window.print()<\/script></body></html>');
    w.document.close();
  };
  const incomeRows=()=>{
    const manual=filteredIncome().map(x=>'<tr><td><b>'+esc(x.voucher_no||'—')+'</b></td><td>'+esc(x.income_date)+'</td><td><b>'+esc(x.source)+'</b></td><td>'+esc(x.reference_no||'—')+'</td><td>'+money(x.gross_amount)+'</td><td>'+money(x.net_settlement_amount)+'</td><td>'+money(x.amount_received)+'</td><td>'+money(x.pending_amount)+'</td><td><span class="fin-pill">'+esc(x.payment_status)+'</span></td><td><button class="fin-link" data-view-income="'+x.id+'">View</button> <button class="fin-link" data-edit-income="'+x.id+'">Edit</button> <button class="fin-link danger" data-delete-income="'+x.id+'">Delete</button></td></tr>').join('');
    const orderRows=filteredPayments().map(x=>{const amount=Number(x.amount_delta||0),reversal=amount<0;return '<tr><td><b>'+esc(x.voucher_no||'—')+'</b></td><td>'+esc(new Date(x.payment_date).toLocaleDateString('en-IN'))+'</td><td><b>OMS Order</b></td><td>'+esc(x.order_no)+(x.customer?' · '+esc(x.customer):'')+'</td><td>'+money(amount)+'</td><td>'+money(amount)+'</td><td>'+money(amount)+'</td><td>'+money(0)+'</td><td><span class="fin-pill">'+(reversal?'Refund / Reversal':'Received')+'</span></td><td>Auto from OMS</td></tr>';}).join('');
    const rows=orderRows+manual;
    return table(['Voucher No. / Order','Payment Date','Source','Order / Ref','Gross / Amount','Net Settlement','Received','Pending','Status','Entry'],rows,'No income or OMS payment entries for this month.');
  };
  const expenseRows=()=>{
    const rows=filteredExpenses().map(x=>{
      const isSalary=x.vendor_name==='SYSTEM: FE Salary Paid';
      const isFe=x.vendor_name==='SYSTEM: FE Delivery Incentive';
      const period=x.payroll_month||x.incentive_month||x.expense_date;
      const monthLabel=period?new Date(String(period).slice(0,10)+'T00:00:00').toLocaleDateString('en-IN',{month:'short',year:'numeric'}).toUpperCase():'';
      const paid=String(x.payment_status||'').toLowerCase()==='paid';
      const displayVendor=isSalary?'SALARY PAID '+monthLabel:isFe?(paid?'FE INCENTIVE PAID '+monthLabel:'FE INCENTIVE '+monthLabel): (x.vendor_name||'—');
      const highlight=isSalary||isFe;
      return '<tr'+(highlight?' class="fin-system-expense"':'')+'><td><b>'+esc(x.voucher_no||'—')+'</b></td><td>'+esc(x.expense_date)+'</td><td><b>'+esc(x.category)+'</b></td><td><b>'+esc(displayVendor)+'</b></td><td>'+esc(x.invoice_no||'—')+'</td><td>'+money(x.base_amount??x.amount)+'</td><td>'+money(x.gst_amount)+'</td><td><b>'+money(x.amount)+'</b></td><td><span class="fin-pill">'+esc(x.payment_status||'Paid')+'</span></td><td><button class="fin-link" data-view-expense="'+x.id+'">View</button> <button class="fin-link" data-edit-expense="'+x.id+'">Edit</button> <button class="fin-link danger" data-delete-expense="'+x.id+'">Delete</button></td></tr>';
    }).join('');
    return table(['Voucher No.','Date','Category','Vendor / Particulars','Bill No.','Taxable','GST','Total','Status','Actions'],rows,'No expense entries for this period.');
  };
  const overview=()=>{
    const m=metrics();
    return head('Accounts & Finance','Income, expenses, GST and business profitability')+
      '<div class="fin-stats">'+stat('Gross Income',money(m.gross),'OMS receipts + platform entries')+stat('Net Settlement Received',money(m.settled),'OMS + marketplace receipts')+stat('Total Expenses',money(m.expTotal),'Recorded expenses')+stat('Net Profit / Loss',money(m.profit),'After platform fees and expenses',m.profit>=0?'positive':'negative')+'</div>'+
      '<div class="fin-grid"><section class="fin-panel"><h3>Income Summary</h3>'+table(['Particulars','Amount'],'<tr><td>OMS order payments received</td><td>'+money(m.direct)+'</td></tr><tr><td>Marketplace / website taxable income</td><td>'+money(m.otherNet)+'</td></tr><tr><td><b>Total income before operating costs</b></td><td><b>'+money(m.incomeNet)+'</b></td></tr>','')+'</section>'+
      '<section class="fin-panel"><h3>Expense Summary</h3>'+table(['Particulars','Amount'],'<tr><td>Recorded business expenses</td><td>'+money(m.expTotal)+'</td></tr><tr><td>Marketplace / shipping deductions</td><td>'+money(m.platform)+'</td></tr><tr><td><b>Total expenses and deductions</b></td><td><b>'+money(m.expenseTotal)+'</b></td></tr>','')+'</section></div>'+
      '<div class="fin-grid"><section class="fin-panel"><h3>GST Position</h3>'+table(['Particulars','Amount'],'<tr><td>Output GST recorded</td><td>'+money(m.gstOut)+'</td></tr><tr><td>Eligible Input Tax Credit</td><td>'+money(m.gstIn)+'</td></tr><tr><td><b>Net GST payable / (credit)</b></td><td><b>'+money(m.gstNet)+'</b></td></tr>','')+'</section><section class="fin-panel"><h3>Marketplace Receivables</h3>'+table(['Particulars','Amount'],'<tr><td>Net settlement amount</td><td>'+money(sum(filteredIncome(),'net_settlement_amount'))+'</td></tr><tr><td>Amount received</td><td>'+money(m.settled)+'</td></tr><tr><td><b>Pending settlement</b></td><td><b>'+money(m.pending)+'</b></td></tr>','')+'</section></div>'+
      '<div class="fin-note">Legacy OMS order invoices do not currently store an item-wise GST split. Direct OMS sales are therefore shown at their order total; GST calculations above cover entries recorded in this Finance module. Do not use this summary as a statutory GST return without reconciling all invoices.</div>';
  };
  const gstPage=()=>{
    const m=metrics(),inc=filteredIncome(),exp=filteredExpenses();
    return head('GST Management','Recorded output tax, eligible input credit and tax breakup')+
      '<div class="fin-stats">'+stat('Output GST',money(m.gstOut),'From platform / other income')+stat('Input GST',money(sum(exp,'gst_amount')),'GST on recorded expenses')+stat('Eligible ITC',money(m.gstIn),'Only expenses marked eligible')+stat('Net GST Position',money(m.gstNet),m.gstNet>=0?'Estimated payable':'Potential credit')+'</div>'+
      '<div class="fin-grid"><section class="fin-panel"><h3>Output GST by tax type</h3>'+table(['Tax Type','Amount'],'<tr><td>CGST</td><td>'+money(sum(inc,'cgst_amount'))+'</td></tr><tr><td>SGST</td><td>'+money(sum(inc,'sgst_amount'))+'</td></tr><tr><td>IGST</td><td>'+money(sum(inc,'igst_amount'))+'</td></tr>','')+'</section><section class="fin-panel"><h3>Input GST by tax type</h3>'+table(['Tax Type','Amount'],'<tr><td>CGST</td><td>'+money(sum(exp,'cgst_amount'))+'</td></tr><tr><td>SGST</td><td>'+money(sum(exp,'sgst_amount'))+'</td></tr><tr><td>IGST</td><td>'+money(sum(exp,'igst_amount'))+'</td></tr>','')+'</section></div>'+
      '<div class="fin-note">GST rate and ITC eligibility must be verified against supplier invoices and applicable GST rules. This module is a management ledger and does not file GSTR-1 or GSTR-3B.</div>';
  };
  const pnlPage=()=>{
    const m=metrics(),inc=filteredIncome(),exp=filteredExpenses();
    const rows='<tr><td>Direct OMS delivered sales (legacy order total)</td><td>'+money(m.direct)+'</td></tr><tr><td>Marketplace / website / other taxable sales</td><td>'+money(m.otherNet)+'</td></tr><tr><td><b>Total operating income</b></td><td><b>'+money(m.incomeNet)+'</b></td></tr><tr><td>Business expenses (net of eligible ITC)</td><td>'+money(m.expTotal)+'</td></tr><tr><td>Marketplace, shipping and other platform charges</td><td>'+money(m.platform)+'</td></tr><tr><td><b>Net operating profit / (loss)</b></td><td><b>'+money(m.profit)+'</b></td></tr>';
    return head('Profit & Loss','Monthly operating result based on recorded transactions')+'<div class="fin-stats">'+stat('Total Income',money(m.incomeNet),'Before expenses')+stat('Business Expenses',money(m.expTotal),'Eligible ITC excluded')+stat('Platform Deductions',money(m.platform),'Fees, shipping and other charges')+stat('Net Profit / Loss',money(m.profit),'Selected period',m.profit>=0?'positive':'negative')+'</div><section class="fin-panel">'+table(['Particulars','Amount'],rows,'No transactions for this period.')+'</section><div class="fin-note">P&L includes actual OMS order payment collections and saved Finance income/expense entries, grouped by payment / expense date. Refunds and payment reversals reduce collections. TDS/TCS are tracked as deductions from settlement, not treated as operating expenses. Direct OMS sales are gross of any GST not separately recorded in the legacy order data.</div>';
  };
  const auditPage=()=>{
    const rows=audit.map(x=>'<tr><td>'+esc(new Date(x.changed_at).toLocaleString('en-IN'))+'</td><td>'+esc(x.table_name)+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.record_id)+'</td><td>'+esc(x.changed_by||'—')+'</td></tr>').join('');
    return head('Finance Audit Log','Recent create, update and delete activity')+table(['Changed At','Table','Action','Record ID','Changed By'],rows,'No audit activity found.');
  };
  const exportCsv=(type)=>{
    const rows=type==='income'?filteredIncome():type==='expenses'?filteredExpenses():[];
    if(!rows.length){alert('No records to export for the selected month.');return;}
    const keys=Object.keys(rows[0]);const csv=[keys.map(csvCell).join(','),...rows.map(r=>keys.map(k=>csvCell(r[k])).join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='vermiveda-'+type+'-'+(month||'all')+'.csv';a.click();URL.revokeObjectURL(url);
  };
  const uploadAttachment=async(file,folder)=>{
    if(!file)return null;
    if(file.size>10*1024*1024)throw new Error('Attachment must be 10 MB or smaller.');
    if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Only PDF, JPG, PNG and WEBP files are allowed.');
    const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const path=folder+'/'+currentUserId+'/'+Date.now()+'_'+safe;
    const r=await sb.storage.from('finance-documents').upload(path,file,{upsert:false,contentType:file.type});
    if(r.error)throw r.error;return r.data.path;
  };
  const viewAttachment=async path=>{
    if(!path){alert('No bill attached.');return;}
    const r=await sb.storage.from('finance-documents').createSignedUrl(path,300);
    if(r.error)return alert(r.error.message);
    window.open(r.data.signedUrl,'_blank','noopener');
  };
  const showIncomeForm=record=>{
    const x=record||{},id=x.id||'',source=x.source||'Meesho';
    const body='<form id="fin-income-form"><input type="hidden" name="id" value="'+esc(id)+'"><div class="fin-form-grid">'+
      '<label>Date<input name="income_date" type="date" value="'+esc(x.income_date||localDate())+'" required></label>'+
      '<label>Income Source<select name="source">'+sources.map(s=>'<option '+(s===source?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      '<label>Order / Settlement Reference<input name="reference_no" value="'+esc(x.reference_no||'')+'" placeholder="Marketplace order / settlement ID"></label>'+
      '<label>Customer Name<input name="customer_name" value="'+esc(x.customer_name||'')+'"></label>'+
      '<label>Invoice Number<input name="invoice_no" value="'+esc(x.invoice_no||'')+'"></label>'+
      '<label>Gross Order Amount (incl. GST)<input name="gross_amount" type="number" min="0" step=".01" value="'+n(x.gross_amount)+'" required></label>'+
      '<label>Discount<input name="discount_amount" type="number" min="0" step=".01" value="'+n(x.discount_amount)+'"></label>'+
      '<label>Refund / Return<input name="refund_amount" type="number" min="0" step=".01" value="'+n(x.refund_amount)+'"></label>'+
      '<label>GST Rate (%)<select name="gst_rate">'+[0,5,12,18,28].map(v=>'<option value="'+v+'" '+(Number(x.gst_rate||0)===v?'selected':'')+'>'+v+'%</option>').join('')+'</select></label>'+
      '<label>GST Amount<input name="gst_amount" type="number" min="0" step=".01" value="'+n(x.gst_amount)+'"></label>'+
      '<label>GST Type<select name="gst_type"><option value="None" '+(x.gst_type==='None'||!x.gst_type?'selected':'')+'>None</option><option value="CGST+SGST" '+(x.gst_type==='CGST+SGST'?'selected':'')+'>CGST + SGST</option><option value="IGST" '+(x.gst_type==='IGST'?'selected':'')+'>IGST</option></select></label>'+
      '<label>Marketplace Commission<input name="marketplace_fee" type="number" min="0" step=".01" value="'+n(x.marketplace_fee)+'"></label>'+
      '<label>Shipping / Logistics Charges<input name="shipping_fee" type="number" min="0" step=".01" value="'+n(x.shipping_fee)+'"></label>'+
      '<label>Other Platform Charges<input name="other_charges" type="number" min="0" step=".01" value="'+n(x.other_charges)+'"></label>'+
      '<label>TDS Deducted<input name="tds_amount" type="number" min="0" step=".01" value="'+n(x.tds_amount)+'"></label>'+
      '<label>TCS Deducted<input name="tcs_amount" type="number" min="0" step=".01" value="'+n(x.tcs_amount)+'"></label>'+
      '<label>Amount Received<input name="amount_received" type="number" min="0" step=".01" value="'+n(x.amount_received)+'"></label>'+
      '<label>Settlement Date<input name="settlement_date" type="date" value="'+esc(x.settlement_date||'')+'"></label>'+
      '<label>Payment Mode<select name="payment_mode"><option value="">Select</option>'+['Bank','UPI','Cash','Marketplace Wallet','Other'].map(s=>'<option '+(x.payment_mode===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      '<label class="fin-span2">Remarks<textarea name="remarks">'+esc(x.remarks||'')+'</textarea></label>'+
      '<label class="fin-span2">Invoice / Settlement File (PDF/JPG/PNG/WEBP)<input name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp"></label>'+
      '</div><div class="fin-calc" id="fin-income-calc"></div><div class="fin-actions"><button type="submit">'+(id?'Update Income':'Save Income')+'</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form>';
    openModal('Income Entry',body);
    const form=root.querySelector('#fin-income-form');
    const calc=()=>{const f=new FormData(form),gross=n(f.get('gross_amount')),discount=n(f.get('discount_amount')),refund=n(f.get('refund_amount')),fee=n(f.get('marketplace_fee')),ship=n(f.get('shipping_fee')),other=n(f.get('other_charges')),tds=n(f.get('tds_amount')),tcs=n(f.get('tcs_amount')),gst=n(f.get('gst_amount'));const taxable=Math.max(0,gross-discount-refund-gst),settle=Math.max(0,gross-discount-refund-fee-ship-other-tds-tcs);root.querySelector('#fin-income-calc').innerHTML='Taxable Value: <b>'+money(taxable)+'</b> · Net Settlement: <b>'+money(settle)+'</b> · Pending: <b>'+money(Math.max(0,settle-n(f.get('amount_received'))))+'</b>';};
    form.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',calc));calc();
    form.onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;const btn=form.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Saving…';try{
      const f=new FormData(form),gross=n(f.get('gross_amount')),discount=n(f.get('discount_amount')),refund=n(f.get('refund_amount')),gst=n(f.get('gst_amount')),fee=n(f.get('marketplace_fee')),ship=n(f.get('shipping_fee')),other=n(f.get('other_charges')),tds=n(f.get('tds_amount')),tcs=n(f.get('tcs_amount')),received=n(f.get('amount_received')),taxable=Math.max(0,gross-discount-refund-gst),settle=Math.max(0,gross-discount-refund-fee-ship-other-tds-tcs),pending=Math.max(0,settle-received),gt=String(f.get('gst_type')),gstType=gt==='CGST+SGST'?'CGST+SGST':gt;if(received>settle)throw new Error('Amount received cannot exceed net settlement amount.');
      let attachment_url=x.attachment_url||null;const file=f.get('attachment');if(file&&file.size)attachment_url=await uploadAttachment(file,'income');
      const data={income_date:f.get('income_date'),source:f.get('source'),reference_no:String(f.get('reference_no')||'').trim()||null,customer_name:String(f.get('customer_name')||'').trim()||null,invoice_no:String(f.get('invoice_no')||'').trim()||null,gross_amount:gross,discount_amount:discount,refund_amount:refund,taxable_amount:taxable,gst_rate:n(f.get('gst_rate')),gst_amount:gst,cgst_amount:gstType==='CGST+SGST'?gst/2:0,sgst_amount:gstType==='CGST+SGST'?gst/2:0,igst_amount:gstType==='IGST'?gst:0,gst_type:gstType,marketplace_fee:fee,shipping_fee:ship,other_charges:other,tds_amount:tds,tcs_amount:tcs,net_settlement_amount:settle,amount_received:received,pending_amount:pending,payment_status:received>=settle?'Received':received>0?'Partially Received':'Pending',payment_mode:f.get('payment_mode')||null,settlement_date:f.get('settlement_date')||null,remarks:String(f.get('remarks')||'').trim()||null,attachment_url,created_by:id?(x.created_by||currentUserId):currentUserId,updated_at:new Date().toISOString()};
      const r=id?await sb.from('oms_finance_income').update(data).eq('id',id):await sb.from('oms_finance_income').insert(data);
      if(r.error)throw r.error;closeModal();await load();render();
    }catch(err){alert('Could not save income: '+err.message);btn.disabled=false;btn.textContent=id?'Update Income':'Save Income';}finally{busy=false;}};
  };
  const showExpenseForm=record=>{
    const x=record||{},id=x.id||'',base=Number(x.base_amount??x.amount??0);
    const body='<form id="fin-expense-form"><input type="hidden" name="id" value="'+esc(id)+'"><div class="fin-form-grid">'+
      '<label>Expense Date<input name="expense_date" type="date" value="'+esc(x.expense_date||localDate())+'" required></label>'+
      '<label>Category<select name="category">'+categories.map(s=>'<option '+(x.category===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      '<label>Vendor / Supplier<input name="vendor_name" value="'+esc(x.vendor_name||'')+'"></label>'+
      '<label>Invoice / Bill Number<input name="invoice_no" value="'+esc(x.invoice_no||'')+'"></label>'+
      '<label class="fin-span2">Description<input name="description" value="'+esc(x.description||'')+'" placeholder="What was purchased / paid for?"></label>'+
      '<label>Taxable / Basic Amount<input name="base_amount" type="number" min="0" step=".01" value="'+base+'" required></label>'+
      '<label>GST Rate (%)<select name="gst_rate">'+[0,5,12,18,28].map(v=>'<option value="'+v+'" '+(Number(x.gst_rate||0)===v?'selected':'')+'>'+v+'%</option>').join('')+'</select></label>'+
      '<label>GST Type<select name="gst_type"><option value="None" '+(!x.gst_type||x.gst_type==='None'?'selected':'')+'>None</option><option value="CGST+SGST" '+(x.gst_type==='CGST+SGST'?'selected':'')+'>CGST + SGST</option><option value="IGST" '+(x.gst_type==='IGST'?'selected':'')+'>IGST</option></select></label>'+
      '<label>GST Amount<input name="gst_amount" type="number" min="0" step=".01" value="'+n(x.gst_amount)+'"></label>'+
      '<label>Supplier GSTIN<input name="supplier_gstin" value="'+esc(x.supplier_gstin||'')+'" maxlength="15"></label>'+
      '<label>ITC Eligible?<select name="itc_eligible"><option value="false" '+(!x.itc_eligible?'selected':'')+'>No</option><option value="true" '+(x.itc_eligible?'selected':'')+'>Yes</option></select></label>'+
      '<label>Total Bill Amount<input name="amount" type="number" min="0" step=".01" value="'+n(x.amount||base+n(x.gst_amount))+'" readonly></label>'+
      '<label>Amount Paid<input name="paid_amount" type="number" min="0" step=".01" value="'+n(x.paid_amount??x.amount??base+n(x.gst_amount))+'"></label>'+
      '<label>Payment Mode<select name="payment_mode"><option value="">Select</option>'+['Cash','UPI','Bank Transfer','Card','Other'].map(s=>'<option '+(x.payment_mode===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      '<label>Payment Date<input name="paid_date" type="date" value="'+esc(x.paid_date||'')+'"></label>'+
      '<label class="fin-span2">Remarks<textarea name="remarks">'+esc(x.remarks||'')+'</textarea></label>'+
      '<label class="fin-span2">Bill / Invoice Attachment (PDF/JPG/PNG/WEBP)<input name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp"></label>'+
      '</div><div class="fin-calc" id="fin-expense-calc"></div><div class="fin-actions"><button type="submit">'+(id?'Update Expense':'Save Expense')+'</button><button type="button" class="secondary" data-close-modal>Cancel</button></div></form>';
    openModal('Expense Entry',body);
    const form=root.querySelector('#fin-expense-form');
    const calc=()=>{const f=new FormData(form),b=n(f.get('base_amount')),g=n(f.get('gst_amount')),paid=n(f.get('paid_amount'));form.elements.amount.value=(b+g).toFixed(2);root.querySelector('#fin-expense-calc').innerHTML='Total Bill: <b>'+money(b+g)+'</b> · Balance: <b>'+money(Math.max(0,b+g-paid))+'</b>';};
    form.elements.base_amount.addEventListener('input',()=>{const rate=n(form.elements.gst_rate.value);form.elements.gst_amount.value=(n(form.elements.base_amount.value)*rate/100).toFixed(2);calc();});
    form.elements.gst_rate.addEventListener('change',()=>{form.elements.gst_amount.value=(n(form.elements.base_amount.value)*n(form.elements.gst_rate.value)/100).toFixed(2);calc();});
    form.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',calc));calc();
    form.onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;const btn=form.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Saving…';try{
      const f=new FormData(form),b=n(f.get('base_amount')),g=n(f.get('gst_amount')),total=b+g,paid=n(f.get('paid_amount')),gt=String(f.get('gst_type')),itc=f.get('itc_eligible')==='true';
      if(paid>total)throw new Error('Amount paid cannot exceed total bill amount.');
      let attachment_url=x.attachment_url||null;const file=f.get('attachment');if(file&&file.size)attachment_url=await uploadAttachment(file,'expenses');
      const data={expense_date:f.get('expense_date'),category:f.get('category'),vendor_name:String(f.get('vendor_name')||'').trim()||null,invoice_no:String(f.get('invoice_no')||'').trim()||null,description:String(f.get('description')||'').trim()||null,base_amount:b,amount:total,gst_rate:n(f.get('gst_rate')),gst_amount:g,gst_type:gt,cgst_amount:gt==='CGST+SGST'?g/2:0,sgst_amount:gt==='CGST+SGST'?g/2:0,igst_amount:gt==='IGST'?g:0,supplier_gstin:String(f.get('supplier_gstin')||'').trim()||null,itc_eligible:itc,payment_mode:f.get('payment_mode')||null,payment_status:paid>=total?'Paid':paid>0?'Partially Paid':'Pending',paid_amount:paid,paid_date:f.get('paid_date')||null,attachment_url,remarks:String(f.get('remarks')||'').trim()||null,created_by:id?(x.created_by||currentUserId):currentUserId,updated_at:new Date().toISOString()};
      const r=id?await sb.from('oms_expenses').update(data).eq('id',id):await sb.from('oms_expenses').insert(data);
      if(r.error)throw r.error;closeModal();await load();render();
    }catch(err){alert('Could not save expense: '+err.message);btn.disabled=false;btn.textContent=id?'Update Expense':'Save Expense';}finally{busy=false;}};
  };
  const openModal=(title,html)=>{
    root.querySelector('.fin-modal')?.remove();
    root.insertAdjacentHTML('beforeend','<div class="fin-modal"><div class="fin-modal-card"><div class="fin-modal-head"><h3>'+title+'</h3><button type="button" class="secondary" data-close-modal>×</button></div>'+html+'</div></div>');
    root.querySelectorAll('[data-close-modal]').forEach(b=>b.onclick=closeModal);
  };
  const closeModal=()=>root.querySelector('.fin-modal')?.remove();
  const viewRecord=async(type,id)=>{
    const x=(type==='income'?income:expenses).find(r=>r.id===id);if(!x)return;
    const path=x.attachment_url;
    const detail=type==='income'
      ?[['Voucher No.',x.voucher_no],['Date',x.income_date],['Source',x.source],['Reference',x.reference_no],['Gross',money(x.gross_amount)],['GST',money(x.gst_amount)],['Platform Fees',money(n(x.marketplace_fee)+n(x.shipping_fee)+n(x.other_charges))],['Net Settlement',money(x.net_settlement_amount)],['Received',money(x.amount_received)],['Pending',money(x.pending_amount)],['Status',x.payment_status]]
      :[['Voucher No.',x.voucher_no],['Date',x.expense_date],['Category',x.category],['Vendor',x.vendor_name],['Bill No.',x.invoice_no],['Taxable',money(x.base_amount)],['GST',money(x.gst_amount)],['Total',money(x.amount)],['Paid',money(x.paid_amount)],['Status',x.payment_status],['ITC Eligible',x.itc_eligible?'Yes':'No']];
    openModal(type==='income'?'Income Details':'Expense Details','<div class="fin-detail">'+detail.map(([k,v])=>'<div><small>'+k+'</small><b>'+esc(v??'—')+'</b></div>').join('')+'</div><div class="fin-actions">'+(path?'<button type="button" id="fin-view-attachment">View Attachment</button>':'')+'<button type="button" id="fin-print-voucher">Print Voucher</button><button type="button" class="secondary" data-close-modal>Close</button></div>');
    root.querySelector('#fin-view-attachment')?.addEventListener('click',()=>viewAttachment(path));
    root.querySelector('#fin-print-voucher')?.addEventListener('click',()=>printVoucher(type,x));
  };
  const render=()=>{
    const m=metrics();
    root.innerHTML='<div class="fin-shell">'+
      '<div class="fin-title"><div><span class="fin-kicker">VERMI VEDA · BUSINESS FINANCE</span><h2>Accounts & Finance</h2><p>Manage platform income, business expenses, settlements and GST.</p></div><div class="fin-filter"><label>Reporting Month<input type="month" id="fin-month" value="'+esc(month)+'"></label><button type="button" class="secondary" id="fin-all">All Months</button></div></div>'+
      '<div class="fin-tabs">'+[['overview','Overview'],['income','Income'],['expenses','Expenses'],['pnl','Profit & Loss'],['gst','GST Reports'],['audit','Audit Log']].map(([k,v])=>'<button type="button" data-fin-tab="'+k+'" class="'+(tab===k?'active':'')+'">'+v+'</button>').join('')+'</div>'+
      '<div class="fin-content">'+(tab==='overview'?overview():tab==='income'?head('Income Management','Meesho, Flipkart, Amazon, Website and other income','<button type="button" id="fin-add-income">＋ Add Income</button><button type="button" class="secondary" id="fin-export-income">Export CSV</button>')+incomeRows():tab==='expenses'?head('Expense Management','Raw material, packaging, advertising and operating costs','<button type="button" id="fin-add-expense">＋ Add Expense</button><button type="button" class="secondary" id="fin-export-expenses">Export CSV</button>')+expenseRows():tab==='pnl'?pnlPage():tab==='gst'?gstPage():auditPage())+'</div>'+
      '<div class="fin-footer"><span>Secure Admin Finance Workspace</span><button type="button" class="secondary" id="fin-print">Print / Save PDF</button><button type="button" class="secondary" id="fin-refresh">Refresh Data</button></div></div>';
    root.querySelectorAll('[data-fin-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.finTab;render();});
    root.querySelector('#fin-month').onchange=e=>{month=e.target.value;render();};
    root.querySelector('#fin-all').onclick=()=>{month='';render();};
    root.querySelector('#fin-add-income')?.addEventListener('click',()=>showIncomeForm());
    root.querySelector('#fin-add-expense')?.addEventListener('click',()=>showExpenseForm());
    root.querySelector('#fin-export-income')?.addEventListener('click',()=>exportCsv('income'));
    root.querySelector('#fin-export-expenses')?.addEventListener('click',()=>exportCsv('expenses'));
    root.querySelector('#fin-print').onclick=()=>window.print();
    root.querySelector('#fin-refresh').onclick=async()=>{try{await load();render();}catch(e){alert(e.message);}};
    root.querySelectorAll('[data-edit-income]').forEach(b=>b.onclick=()=>showIncomeForm(income.find(x=>x.id===b.dataset.editIncome)));
    root.querySelectorAll('[data-edit-expense]').forEach(b=>b.onclick=()=>showExpenseForm(expenses.find(x=>x.id===b.dataset.editExpense)));
    root.querySelectorAll('[data-view-income]').forEach(b=>b.onclick=()=>viewRecord('income',b.dataset.viewIncome));
    root.querySelectorAll('[data-view-expense]').forEach(b=>b.onclick=()=>viewRecord('expense',b.dataset.viewExpense));
    root.querySelectorAll('[data-delete-income]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this income record? This action is recorded in the finance audit log.'))return;const r=await sb.from('oms_finance_income').delete().eq('id',b.dataset.deleteIncome);if(r.error)return alert(r.error.message);await load();render();});
    root.querySelectorAll('[data-delete-expense]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this expense record? This action is recorded in the finance audit log.'))return;const r=await sb.from('oms_expenses').delete().eq('id',b.dataset.deleteExpense);if(r.error)return alert(r.error.message);await load();render();});
  };
  try { root.innerHTML='<div class="fin-loading">Loading Accounts & Finance…</div>'; await load(); render(); }
  catch(err){ root.innerHTML='<div class="fin-error">Accounts & Finance could not load: '+esc(err.message)+'<p>Check the administrator login and Finance database permissions, then refresh.</p></div>'; }
}
