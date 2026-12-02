<?php
/**
 * Reusable Fenster enquiry form.
 *
 * @package Fenster
 */

if (! defined('ABSPATH')) {
    exit;
}

$args = wp_parse_args($args ?? [], [
    'class' => 'fg-form',
    'id' => '',
    'source' => 'Website',
    'button_label' => 'Send enquiry',
    'project_type' => 'Residential windows and doors',
    'project_options' => [],
    'show_company' => false,
    'compact' => false,
    'lock_project_type' => false,
    'consultation_booking' => false,
    'audience' => '',
]);

/*
 * The enquiry-type gate defaults to the audience the page is already speaking to:
 * homeowner everywhere except commercial routes, which pass show_company. Both
 * buttons stay available so a visitor who landed on the wrong page can switch.
 */
$audience = in_array($args['audience'], ['homeowner', 'business'], true)
    ? $args['audience']
    : (! empty($args['show_company']) ? 'business' : 'homeowner');
$business_project_type = 'Commercial glazing';
$homeowner_project_type = (string) $args['project_type'] !== $business_project_type
    ? (string) $args['project_type']
    : 'Residential windows and doors';
$default_project_type = $audience === 'business' ? $business_project_type : $homeowner_project_type;

$project_options = is_array($args['project_options']) && ! empty($args['project_options'])
    ? $args['project_options']
    : [
        'Residential windows and doors',
        'Bifold or sliding doors',
        'Entrance doors',
        'Roof lanterns or integral blinds',
        'Replacement glass or repairs',
        'Commercial glazing',
    ];
$phone_pattern = '^(?:\+44|0044|0)[0-9\s().-]{9,18}$';
$postcode_pattern = '^([Gg][Ii][Rr]\s?0[Aa]{2}|[A-Za-z]{1,2}[0-9][A-Za-z0-9]?\s?[0-9][A-Za-z]{2})$';
$bank_holidays = function_exists('fenster_consultation_bank_holidays') ? fenster_consultation_bank_holidays() : [];
$status = sanitize_key(wp_unslash($_GET['fenster_enquiry'] ?? ''));
$notices = [
    /* Was "The Fenster team now has your details", which is the third-person
       voice STYLE.md rules out. Same fault as the consultation copy above and
       fixed in the same pass. */
    'success' => ['title' => 'Thanks - your enquiry has been received.', 'copy' => 'We have your details and will come back to you as soon as we can.'],
    /* Project details came off this list when the message box became optional
       (owner approved 2026-08-13). The server gate no longer checks it, so
       naming it here would send people back to a field they can leave empty. */
    'missing' => ['title' => 'Please check the highlighted details.', 'copy' => 'Name, email, phone, postcode, project type and privacy confirmation are required.'],
    'bad_email' => ['title' => 'Please check your email address.', 'copy' => 'Enter a valid email address so the team can reply.'],
    'bad_phone' => ['title' => 'Please check your phone number.', 'copy' => 'Enter a valid UK phone number, such as 01908 429200 or 07123 456789.'],
    'bad_postcode' => ['title' => 'Please check your postcode.', 'copy' => 'Enter a valid UK postcode.'],
    'bad_appointment' => ['title' => 'Please choose another appointment time.', 'copy' => sprintf('Consultations can be requested Monday to Friday in the next 30 days, between %s, excluding bank holidays and times that have already passed.', fenster_consultation_hours('and'))],
    'invalid' => ['title' => 'The form session expired.', 'copy' => 'Please refresh the page and send your enquiry again.'],
    'error' => ['title' => 'We could not save that enquiry.', 'copy' => 'Please call 01908 429200 or email info@fensterglazing.com and the team will help.'],
];
?>

<form
    <?php if (! empty($args['id'])) : ?>id="<?php echo esc_attr((string) $args['id']); ?>"<?php endif; ?>
    class="<?php echo esc_attr((string) $args['class']); ?> fg-enquiry-form"
    action="<?php echo esc_url(admin_url('admin-post.php')); ?>"
    method="post"
    enctype="multipart/form-data"
    data-fg-enquiry-form
    data-ajax-url="<?php echo esc_url(admin_url('admin-ajax.php')); ?>">
    <div class="fg-enquiry-form__feedback" data-fg-enquiry-feedback tabindex="-1" hidden></div>
    <?php if (isset($notices[$status])) : ?>
        <div class="fg-enquiry-form__notice fg-enquiry-form__notice--<?php echo esc_attr($status); ?>" role="<?php echo $status === 'success' ? 'status' : 'alert'; ?>">
            <strong><?php echo esc_html($notices[$status]['title']); ?></strong>
            <span><?php echo esc_html($notices[$status]['copy']); ?></span>
        </div>
    <?php endif; ?>

    <?php if (! empty($args['consultation_booking'])) : ?>
        <input type="hidden" name="project_type" value="Consultation request">
        <input type="hidden" name="appointment_date" value="" data-fg-consultation-date required>
        <input type="hidden" name="appointment_time" value="" data-fg-consultation-time required>

        <div class="fg-consultation-booking" data-fg-consultation-booking data-fg-consultation-bank-holidays="<?php echo esc_attr(wp_json_encode($bank_holidays)); ?>">
            <noscript>
                <style>.fg-consultation-booking__stage[data-fg-consultation-stage]{display:none!important}.fg-consultation-booking__stage[data-fg-consultation-stage="details"]{display:block!important}</style>
                <p><?php echo esc_html(sprintf(__('Appointments are available Monday to Friday, from %s, excluding bank holidays.', 'fenster'), fenster_consultation_hours())); ?></p>
                <label><span><?php esc_html_e('Preferred weekday', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><input type="date" name="appointment_date" min="<?php echo esc_attr(wp_date('Y-m-d', null, fenster_consultation_timezone())); ?>" max="<?php echo esc_attr(wp_date('Y-m-d', strtotime('+30 days'), fenster_consultation_timezone())); ?>" required></label>
                <label><span><?php esc_html_e('Preferred time', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><select name="appointment_time" required><option value=""><?php esc_html_e('Select a time', 'fenster'); ?></option><?php foreach (fenster_consultation_times() as $time) : ?><?php $time_label = fenster_consultation_time_label($time); ?><option value="<?php echo esc_attr($time); ?>"><?php echo esc_html($time_label); ?></option><?php endforeach; ?></select></label>
            </noscript>
            <div class="fg-consultation-booking__head" data-fg-consultation-head>
                <button class="fg-consultation-booking__back" type="button" data-fg-consultation-back="date" aria-label="<?php esc_attr_e('Back to date selection', 'fenster'); ?>" title="<?php esc_attr_e('Back to date selection', 'fenster'); ?>" hidden><span aria-hidden="true">&#8592;</span></button>
                <button class="fg-consultation-booking__back" type="button" data-fg-consultation-back="time" aria-label="<?php esc_attr_e('Back to time selection', 'fenster'); ?>" title="<?php esc_attr_e('Back to time selection', 'fenster'); ?>" hidden><span aria-hidden="true">&#8592;</span></button>
                <div class="fg-consultation-booking__head-text" data-fg-consultation-head-text aria-live="polite">
                    <span data-fg-consultation-step><?php esc_html_e('Step 1 of 3', 'fenster'); ?></span>
                    <strong data-fg-consultation-title><?php esc_html_e('Pick a date for your free consultation.', 'fenster'); ?></strong>
                    <p data-fg-consultation-subtitle><?php esc_html_e('Tell us when suits and we will confirm it by phone or email. One of our experts comes to you, talks through the options for your property and prices the job before they leave. It is free, whether you go ahead or not.', 'fenster'); ?></p>
                </div>
            </div>
            <div class="fg-consultation-booking__panel" data-fg-consultation-panel>
            <div class="fg-consultation-booking__stage" data-fg-consultation-stage="date" data-step="<?php esc_attr_e('Step 1 of 3', 'fenster'); ?>" data-title="<?php esc_attr_e('Pick a date for your free consultation.', 'fenster'); ?>">
                <div class="fg-consultation-booking__calendar" data-fg-consultation-calendar aria-live="polite"></div>
                <p class="fg-consultation-booking__availability" aria-label="<?php esc_attr_e('Consultation availability', 'fenster'); ?>">
                    <span><?php esc_html_e('Monday to Friday', 'fenster'); ?></span>
                    <span><?php echo esc_html(fenster_consultation_hours()); ?></span>
                    <span><?php esc_html_e('Bank holidays excluded', 'fenster'); ?></span>
                </p>
            </div>
            <div class="fg-consultation-booking__stage" data-fg-consultation-stage="time" data-step="<?php esc_attr_e('Step 2 of 3', 'fenster'); ?>" data-title="<?php echo esc_attr(sprintf(__('Choose a time between %s.', 'fenster'), fenster_consultation_hours('and'))); ?>" hidden>
                <div class="fg-consultation-booking__time-options" role="group" aria-label="<?php esc_attr_e('Available consultation times', 'fenster'); ?>">
                    <?php foreach (fenster_consultation_times() as $time) : ?>
                        <?php $time_label = fenster_consultation_time_label($time); ?>
                        <button type="button" data-fg-consultation-time-option data-time="<?php echo esc_attr($time); ?>" aria-pressed="false"><?php echo esc_html($time_label); ?></button>
                    <?php endforeach; ?>
                </div>
            </div>
            <div class="fg-consultation-booking__stage" data-fg-consultation-stage="details" data-step="<?php esc_attr_e('Step 3 of 3', 'fenster'); ?>" data-title="<?php esc_attr_e('Your details', 'fenster'); ?>" hidden>
                <div class="fg-consultation-booking__details">
                    <div class="fg-enquiry-form__row">
                    <label><span><?php esc_html_e('Your name', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><input type="text" name="name" autocomplete="name" required></label>
                    <label><span><?php esc_html_e('Phone number', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><input type="tel" name="phone" autocomplete="tel" inputmode="tel" pattern="<?php echo esc_attr($phone_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK phone number.', 'fenster'); ?>" required></label>
                </div>
                <div class="fg-enquiry-form__row">
                    <label><span><?php esc_html_e('Email address', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><input type="email" name="email" autocomplete="email" required></label>
                    <label><span><?php esc_html_e('Postcode', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span><input type="text" name="location" autocomplete="postal-code" inputmode="text" pattern="<?php echo esc_attr($postcode_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK postcode.', 'fenster'); ?>" required></label>
                </div>
                <label class="fg-enquiry-form__message"><span><?php esc_html_e('What would you like to discuss?', 'fenster'); ?> <em><?php esc_html_e('Optional', 'fenster'); ?></em></span><textarea name="message" rows="4" placeholder="<?php esc_attr_e('Tell us about your windows, doors, glazing, repairs or showroom visit.', 'fenster'); ?>"></textarea></label>
                <label class="fg-enquiry-form__consent"><input type="checkbox" name="privacy" value="1" required><span><?php printf(wp_kses(__('I agree that Fenster can use these details to respond to my enquiry. See the <a href="%s">privacy policy</a>.', 'fenster'), ['a' => ['href' => []]]), esc_url(home_url('/privacy-policy/'))); ?></span></label>
                <div class="fg-enquiry-form__footer"><button class="button" type="submit"><span><?php echo esc_html((string) $args['button_label']); ?></span><i aria-hidden="true">&rarr;</i></button><small><?php esc_html_e('Your preferred time is a request. We will confirm your appointment directly.', 'fenster'); ?></small></div>
                </div>
            </div>
            </div>
        </div>
    <?php elseif (! empty($args['compact'])) : ?>
        <div class="fg-enquiry-form__compact-grid">
            <input type="hidden" name="project_type" value="<?php echo esc_attr((string) $args['project_type']); ?>">
            <label>
                <span><?php esc_html_e('Your name', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="text" name="name" autocomplete="name" required>
            </label>
            <label>
                <span><?php esc_html_e('Phone number', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="tel" name="phone" autocomplete="tel" inputmode="tel" pattern="<?php echo esc_attr($phone_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK phone number.', 'fenster'); ?>" required>
            </label>
            <label>
                <span><?php esc_html_e('Email address', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="email" name="email" autocomplete="email" required>
            </label>
            <label>
                <span><?php esc_html_e('Postcode', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="text" name="location" autocomplete="postal-code" inputmode="text" pattern="<?php echo esc_attr($postcode_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK postcode.', 'fenster'); ?>" required>
            </label>
            <label class="fg-enquiry-form__message fg-enquiry-form__compact-wide">
                <span><?php esc_html_e('Project details', 'fenster'); ?> <em><?php esc_html_e('Optional', 'fenster'); ?></em></span>
                <textarea name="message" rows="4" placeholder="<?php esc_attr_e('What would you like to change? Approximate sizes, number of items, access notes or anything else useful.', 'fenster'); ?>"></textarea>
            </label>
            <label class="fg-enquiry-form__compact-wide">
                <span><?php esc_html_e('Photos or files', 'fenster'); ?></span>
                <input type="file" name="attachments[]" accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" multiple>
                <small><?php esc_html_e('Optional. Add photos, drawings, schedules or documents up to 8MB each.', 'fenster'); ?></small>
            </label>

            <label class="fg-enquiry-form__consent fg-enquiry-form__compact-wide">
                <input type="checkbox" name="privacy" value="1" required>
                <span>
                    <?php
                    printf(
                        wp_kses(
                            __('I agree that Fenster can use these details to respond to my enquiry. See the <a href="%s">privacy policy</a>.', 'fenster'),
                            ['a' => ['href' => []]]
                        ),
                        esc_url(home_url('/privacy-policy/'))
                    );
                    ?>
                </span>
            </label>

            <div class="fg-enquiry-form__footer fg-enquiry-form__compact-wide">
                <button class="button" type="submit">
                    <span><?php echo esc_html((string) $args['button_label']); ?></span>
                    <i aria-hidden="true">&rarr;</i>
                </button>
                <small><?php esc_html_e('Your enquiry is securely saved before email delivery.', 'fenster'); ?></small>
            </div>
        </div>
    <?php else : ?>
    <input type="hidden" name="project_type" value="<?php echo esc_attr(empty($args['lock_project_type']) ? $default_project_type : (string) $args['project_type']); ?>" data-fg-project-type>
    <?php if (empty($args['lock_project_type'])) : ?>
        <fieldset class="fg-enquiry-form__audience" data-fg-audience-gate>
            <legend><?php esc_html_e('Choose enquiry type', 'fenster'); ?></legend>
            <div class="fg-enquiry-form__audience-options">
                <button type="button" class="<?php echo esc_attr($audience === 'homeowner' ? 'is-active' : ''); ?>" data-fg-audience-choice data-project-type="<?php echo esc_attr($homeowner_project_type); ?>" aria-pressed="<?php echo esc_attr($audience === 'homeowner' ? 'true' : 'false'); ?>">
                    <b aria-hidden="true">01</b>
                    <span><?php esc_html_e('Homeowner', 'fenster'); ?></span>
                    <small><?php esc_html_e('Windows, doors, glass, repairs or home improvements for your property.', 'fenster'); ?></small>
                    <i aria-hidden="true"><?php esc_html_e('Continue', 'fenster'); ?></i>
                </button>
                <button type="button" class="<?php echo esc_attr($audience === 'business' ? 'is-active' : ''); ?>" data-fg-audience-choice data-project-type="<?php echo esc_attr($business_project_type); ?>" aria-pressed="<?php echo esc_attr($audience === 'business' ? 'true' : 'false'); ?>">
                    <b aria-hidden="true">02</b>
                    <span><?php esc_html_e('Business', 'fenster'); ?></span>
                    <small><?php esc_html_e('Commercial sites, schools, offices, shopfronts, schedules or tender work.', 'fenster'); ?></small>
                    <i aria-hidden="true"><?php esc_html_e('Continue', 'fenster'); ?></i>
                </button>
            </div>
        </fieldset>
    <?php endif; ?>

    <div class="fg-enquiry-form__body" data-fg-audience-body>
    <div class="fg-enquiry-form__body-head">
        <?php /* Not a step: the enquiry-type gate above is pre-selected, so there is nothing to complete first. */ ?>
        <span><?php esc_html_e('Project enquiry', 'fenster'); ?></span>
        <strong><?php esc_html_e('Tell us the basics.', 'fenster'); ?></strong>
        <?php
        /* Was "Fenster can confirm the exact specification after survey", the
           third-person voice STYLE.md rules out. The consent line below keeps
           the brand name on purpose: there it names the party receiving the
           data, which is what a privacy statement is supposed to do. */
        ?>
        <p><?php esc_html_e('A few useful details are enough. We confirm the exact specification after survey.', 'fenster'); ?></p>
    </div>

    <fieldset class="fg-enquiry-form__step">
        <legend><?php esc_html_e('Your contact details', 'fenster'); ?></legend>
        <div class="fg-enquiry-form__row">
            <label>
                <span><?php esc_html_e('Your name', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="text" name="name" autocomplete="name" required>
            </label>
            <?php if (! empty($args['show_company'])) : ?>
                <label>
                    <span><?php esc_html_e('Company', 'fenster'); ?></span>
                    <input type="text" name="company" autocomplete="organization">
                </label>
            <?php else : ?>
                <label>
                    <span><?php esc_html_e('Phone number', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                    <input type="tel" name="phone" autocomplete="tel" inputmode="tel" pattern="<?php echo esc_attr($phone_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK phone number.', 'fenster'); ?>" required>
                </label>
            <?php endif; ?>
        </div>
    </fieldset>

    <fieldset class="fg-enquiry-form__step">
        <legend><?php esc_html_e('How should we reply?', 'fenster'); ?></legend>
        <div class="fg-enquiry-form__row">
            <label>
                <span><?php esc_html_e('Email address', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="email" name="email" autocomplete="email" required>
            </label>
            <label>
                <span><?php echo esc_html(! empty($args['show_company']) ? 'Phone number' : 'Postcode'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input
                    type="<?php echo ! empty($args['show_company']) ? 'tel' : 'text'; ?>"
                    name="<?php echo ! empty($args['show_company']) ? 'phone' : 'location'; ?>"
                    autocomplete="<?php echo ! empty($args['show_company']) ? 'tel' : 'postal-code'; ?>"
                    inputmode="<?php echo ! empty($args['show_company']) ? 'tel' : 'text'; ?>"
                    pattern="<?php echo esc_attr(! empty($args['show_company']) ? $phone_pattern : $postcode_pattern); ?>"
                    title="<?php echo esc_attr(! empty($args['show_company']) ? __('Enter a valid UK phone number.', 'fenster') : __('Enter a valid UK postcode.', 'fenster')); ?>"
                    required>
            </label>
        </div>
        <?php if (! empty($args['show_company'])) : ?>
            <label>
                <span><?php esc_html_e('Postcode', 'fenster'); ?> <em><?php esc_html_e('Required', 'fenster'); ?></em></span>
                <input type="text" name="location" autocomplete="postal-code" inputmode="text" pattern="<?php echo esc_attr($postcode_pattern); ?>" title="<?php esc_attr_e('Enter a valid UK postcode.', 'fenster'); ?>" required>
            </label>
        <?php endif; ?>
    </fieldset>

    <fieldset class="fg-enquiry-form__step">
        <legend><?php esc_html_e('A few project details', 'fenster'); ?></legend>
        <label class="fg-enquiry-form__message">
            <span><?php esc_html_e('Tell us about your project', 'fenster'); ?> <em><?php esc_html_e('Optional', 'fenster'); ?></em></span>
            <textarea name="message" rows="5" placeholder="<?php esc_attr_e('What would you like to change? Approximate sizes, number of items, access notes or anything else useful.', 'fenster'); ?>"></textarea>
            <small><?php esc_html_e('Add photos, drawings or schedules below if they help explain the project.', 'fenster'); ?></small>
        </label>

        <label>
            <span><?php esc_html_e('Photos or files', 'fenster'); ?></span>
            <input type="file" name="attachments[]" accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" multiple>
            <small><?php esc_html_e('Optional. Add photos, drawings, schedules or documents up to 8MB each.', 'fenster'); ?></small>
        </label>

        <label class="fg-enquiry-form__consent">
            <input type="checkbox" name="privacy" value="1" required>
            <span>
                <?php
                printf(
                    wp_kses(
                        __('I agree that Fenster can use these details to respond to my enquiry. See the <a href="%s">privacy policy</a>.', 'fenster'),
                        ['a' => ['href' => []]]
                    ),
                    esc_url(home_url('/privacy-policy/'))
                );
                ?>
            </span>
        </label>

        <div class="fg-enquiry-form__footer">
            <button class="button" type="submit">
                <span><?php echo esc_html((string) $args['button_label']); ?></span>
                <i aria-hidden="true">&rarr;</i>
            </button>
            <small><?php esc_html_e('Your enquiry is securely saved before email delivery.', 'fenster'); ?></small>
            </div>
    </fieldset>
    </div>
    <?php endif; ?>

    <?php /* THE TRAP MUST NOT LOOK LIKE A FIELD A BROWSER KNOWS HOW TO FILL. It was
             `company_website` under a "Company website" label, and Chrome and
             Safari fill fields by name and label semantics whatever `autocomplete`
             says, `aria-hidden` or not. Result by 2026-09-07: two enquiries ever
             flagged, both real customers (Chris Brookes 3 Sep, Neil Francis 6 Sep)
             whose browsers autofilled it alongside their name and phone, and zero
             bots. The name and label are now meaningless to an autofill
             classifier. The wrapper, tabindex and aria-hidden are unchanged. */ ?>
    <div class="fg-enquiry-form__trap" aria-hidden="true">
        <label>
            <span><?php esc_html_e('Leave this empty', 'fenster'); ?></span>
            <input type="text" name="fg_check_1a" tabindex="-1" autocomplete="off">
        </label>
    </div>
    <input type="hidden" name="action" value="fenster_submit_enquiry">
    <input type="hidden" name="source" value="<?php echo esc_attr((string) $args['source']); ?>">
    <input type="hidden" name="page_url" value="<?php echo esc_url((string) home_url(wp_unslash($_SERVER['REQUEST_URI'] ?? '/'))); ?>">
    <input type="hidden" name="journey_ref" value="" data-fg-journey-ref>
    <input type="hidden" name="visitor_id" value="" data-fg-visitor-id>
    <input type="hidden" name="analytics_consent" value="0" data-fg-analytics-consent>
    <?php /* Google Ads click id, so a won job can be reported back as an offline conversion. Stays in WordPress; never relayed to the Marketing Dashboard. */ ?>
    <input type="hidden" name="ad_click_id" value="" data-fg-ad-click-id>
    <input type="hidden" name="ad_tracker" value="" data-fg-ad-tracker>
    <?php /* Consent-free ad reference, derived server-side from the click id in the landing URL. This is what joins a lead back to the campaign that paid for it when the visitor has not accepted cookies. Opaque and one-way: it cannot yield the click id. */ ?>
    <input type="hidden" name="marketing_ref" value="" data-fg-marketing-ref>
    <input type="hidden" name="marketing_consent" value="0" data-fg-marketing-consent>
    <input type="hidden" name="fenster_started_at" value="<?php echo esc_attr((string) time()); ?>">
    <?php wp_nonce_field('fenster_submit_enquiry', 'fenster_enquiry_nonce'); ?>
</form>
