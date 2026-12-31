package com.allegaeon.catworld.security;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.Set;

@Component
public class StaffRecoveryMail {
    private static final Set<String> LOOPBACK = Set.of("localhost", "127.0.0.1", "[::1]");
    private final JavaMailSender sender;
    private final String origin;
    private final String from;

    StaffRecoveryMail(ObjectProvider<JavaMailSender> sender,
                      @Value("${spring.mail.host:}") String host,
                      @Value("${catworld.recovery.admin-origin}") String origin,
                      @Value("${catworld.recovery.mail-from}") String from) {
        this.sender = host.isBlank() ? null : sender.getIfAvailable();
        this.origin = adminOrigin(origin);
        this.from = singleAddress(from);
    }

    public boolean available() {
        return sender != null && origin != null && from != null;
    }

    public String verificationAddress(String address) {
        return singleAddress(address);
    }

    public boolean sendVerification(String email, String token, String language) {
        var link = origin + "/login/verify-recovery-email#" + token;
        var english = "en".equals(language);
        return send(email,
                english ? "Verify your CatWorld recovery email" : "Verificá tu correo de recuperación de CatWorld",
                english ? "Open this link to confirm your CatWorld recovery email. It expires in 20 minutes.\n\n" + link
                        : "Abrí este enlace para confirmar tu correo de recuperación de CatWorld. Vence en 20 minutos.\n\n" + link);
    }

    boolean sendPasswordReset(String email, String token, String language) {
        var link = origin + "/login/reset-password#" + token;
        var english = "en".equals(language);
        return send(email,
                english ? "Reset your CatWorld password" : "Restablecé tu contraseña de CatWorld",
                english ? "Open this link to choose a new CatWorld password. It expires in 20 minutes. If you did not request it, you can ignore this message.\n\n" + link
                        : "Abrí este enlace para elegir una contraseña nueva de CatWorld. Vence en 20 minutos. Si no pediste el cambio, podés ignorar este mensaje.\n\n" + link);
    }

    private boolean send(String email, String subject, String body) {
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject(subject);
        message.setText(body);
        try {
            sender.send(message);
            return true;
        } catch (MailException failure) {
            // A transport failure can follow delivery. Keep the link valid and tell the requester.
            return false;
        }
    }

    private static String singleAddress(String input) {
        if (input == null || input.indexOf('\r') >= 0 || input.indexOf('\n') >= 0) return null;
        var candidate = input.strip();
        if (candidate.isEmpty() || candidate.length() > 254) return null;
        try {
            var address = new InternetAddress(candidate, true);
            address.validate();
            return candidate.equals(address.getAddress()) && address.getPersonal() == null && !address.isGroup()
                    ? candidate : null;
        } catch (AddressException invalid) {
            return null;
        }
    }

    private static String adminOrigin(String value) {
        if (value.isBlank()) return null;
        try {
            var uri = URI.create(value.strip());
            if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getRawQuery() != null
                    || uri.getRawFragment() != null || (!uri.getRawPath().isEmpty() && !"/".equals(uri.getRawPath()))) {
                return null;
            }
            if (!"https".equals(uri.getScheme())
                    && !("http".equals(uri.getScheme()) && LOOPBACK.contains(uri.getHost()))) return null;
            return uri.getScheme() + "://" + uri.getRawAuthority();
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}
