package app.expensediary;

import java.util.regex.Pattern;

/** Which messages leave the phone. The server decides what is really a payment; this only keeps everything else at home. */
final class Rules {
    private static final Pattern MONEY = Pattern.compile("(?:\\brs\\b\\.?|\\brs\\.?(?=\\d)|\\binr\\b\\.?|\\binr(?=\\d)|₹|\\brupees\\b)\\s*:?\\s*\\d", Pattern.CASE_INSENSITIVE);
    private static final Pattern MOVED = Pattern.compile("\\b(?:debited|debit|spent|sent|paid|withdrawn|withdrawal|deducted|purchase|transferred|credited|credit|received|deposited|refunded|refund|reversed|dr|cr)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CODE = Pattern.compile("\\b(?:otp|one[- ]time (?:password|pin)|verification code|security code)\\b[^.]{0,40}?\\b\\d{4,8}\\b|\\b\\d{4,8}\\b\\s*(?:is|as)\\s+(?:your|the|an?)?\\s*[\\w\\s]{0,30}\\b(?:otp|one[- ]time (?:password|pin)|code|password)\\b", Pattern.CASE_INSENSITIVE);

    private Rules() {}

    /** Banks send from a name like VM-PNBSMS or a short number. A full phone number is a person. */
    static boolean fromAPerson(String sender) {
        if (sender == null) return false;
        for (int i = 0; i < sender.length(); i++) if (Character.isLetter(sender.charAt(i))) return false;
        return sender.replaceAll("\\D", "").length() >= 10;
    }

    static boolean worthSending(String sender, String text) {
        return text != null && !fromAPerson(sender) && MONEY.matcher(text).find() && MOVED.matcher(text).find() && !CODE.matcher(text).find();
    }
}
