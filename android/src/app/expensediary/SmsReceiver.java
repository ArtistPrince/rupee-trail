package app.expensediary;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/** The phone wakes this for each new SMS, even when the app is closed. */
public class SmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(i.getAction()) || Diary.key(c) == null) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(i);
        if (parts == null || parts.length == 0) return;
        StringBuilder text = new StringBuilder(); String sender = null;
        for (SmsMessage m : parts) { if (m == null) continue; if (m.getMessageBody() != null) text.append(m.getMessageBody()); if (sender == null) sender = m.getOriginatingAddress(); }
        if (Rules.worthSending(sender, text.toString())) SendJob.add(c, text.toString(), sender);
    }
}
