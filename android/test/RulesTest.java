package app.expensediary;

/** Made-up messages. Run by `node scripts/android.js`. */
public class RulesTest {
    static int bad = 0;
    static void is(boolean want, String sender, String text) { if (Rules.worthSending(sender, text) != want) { bad++; System.out.println((want ? "should send: " : "should keep: ") + sender + " | " + text); } }
    public static void main(String[] a) {
        String b = "VM-PNBSMS-S";
        is(true, b, "A/c XX1234 debited INR 250.00 Dt 05-12-26 10:15:00 to SWIGGY thru UPI:600000000001.Bal INR 5000.00 Not u?-PNB");
        is(true, b, "Ac XXXXXXXX00001234 Credited with Rs.500.00 , 05-12-26 10:15:00 thru UPI/600000000022 From ROHIT SINGH/. Aval Bal 6000.00 CR -PNB");
        is(true, "AX-HDFCBK", "Sent Rs.40.00 From HDFC Bank A/C *1234 To RAPIDO On 05/12/26 Ref 600000000002 Not You? Call 18002586161");
        is(true, "JD-ICICIT", "ICICI Bank Acct XX307 debited for Rs 5000.00 on 05-Dec-26; GROWW credited. UPI:600000000003.");
        is(true, "AD-SBIUPI", "Dear UPI user A/C X1234 debited by 60.0 on date 05Dec26 trf to TEA Refno 600000000004. If not u? call 1800111109. Rs60 -SBI");
        is(true, "56767", "Rs2,499 spent on your card ending 1234 at AMAZON. Never share your OTP with anyone.");
        is(true, "VK-AXISBK", "₹179 paid to SPOTIFY from A/c 1234");
        is(false, b, "482913 is your OTP for Rs 500 debited on A/c XX1234 -PNB");
        is(false, b, "OTP for txn of INR 500 paid at AMAZON is 482913. Do not share.");
        is(false, "+919812345678", "bhai Rs. 500 credited kar diye");
        is(false, "9812345678", "Rs 200 received, thanks");
        is(false, "VM-SHOPPE", "Flat 50% off today only");
        is(false, "VM-AIRTEL", "Your parcel was received at the hub");
        is(false, b, null);
        System.out.println(bad == 0 ? "message rules: ok" : bad + " wrong"); System.exit(bad == 0 ? 0 : 1);
    }
}
